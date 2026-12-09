package server

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

var errRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
	Message: "Too many attempts. Please wait a minute and try again."}

// ---- auth ----

func (a *App) authConfig(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{"google": a.Google != nil, "devLogin": a.Cfg.DevLogin,
		"passwordLogin": a.Cfg.PasswordLoginEnabled(), "supportName": a.supportName()})
}

func (a *App) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{Name: auth.CookieName, Value: token, Path: "/", HttpOnly: true,
		Secure: a.Cfg.SecureCookies(), SameSite: http.SameSiteLaxMode, MaxAge: int(a.Sessions.TTL().Seconds())})
}

func (a *App) clearCookie(w http.ResponseWriter, name, path string) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: path, HttpOnly: true,
		Secure: a.Cfg.SecureCookies(), SameSite: http.SameSiteLaxMode, MaxAge: -1})
}

func (a *App) googleStart(w http.ResponseWriter, r *http.Request) {
	if a.Google == nil {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	if ok, _ := a.ipLimiter.Allow("google:" + ClientIP(r)); !ok {
		a.fail(w, r, errRateLimited)
		return
	}
	app := r.URL.Query().Get("app")
	if app == "" {
		app = auth.AppWeb
	}
	if !auth.ValidApp(app) {
		a.fail(w, r, httpx.Validation("app must be web, admin or mobile."))
		return
	}
	flow := auth.NewFlow(app, r.URL.Query().Get("redirect"))
	if app == auth.AppMobile {
		flow.Challenge = r.URL.Query().Get("challenge")
		if !auth.ValidChallenge(flow.Challenge) {
			a.fail(w, r, httpx.Validation("challenge must be the S256 PKCE challenge (43 characters)."))
			return
		}
	}
	// SameSite=Lax: the cookie must accompany the top-level redirect back from Google.
	http.SetCookie(w, &http.Cookie{Name: auth.FlowCookieName, Value: flow.Encode(), Path: "/api/auth/google",
		HttpOnly: true, Secure: a.Cfg.SecureCookies(), SameSite: http.SameSiteLaxMode, MaxAge: int(auth.FlowTTL.Seconds())})
	http.Redirect(w, r, a.Google.AuthCodeURL(flow), http.StatusFound)
}

func (a *App) googleCallback(w http.ResponseWriter, r *http.Request) {
	if a.Google == nil {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	app := auth.AppWeb // until the flow cookie says otherwise
	failed := func(reason string, err error) {
		a.Log.Warn("google sign-in failed", "id", httpx.GetRequestID(r.Context()), "reason", reason, "app", app, "err", err)
		http.Redirect(w, r, auth.AuthErrorRedirect(app), http.StatusFound)
	}
	c, err := r.Cookie(auth.FlowCookieName)
	a.clearCookie(w, auth.FlowCookieName, "/api/auth/google")
	if err != nil {
		failed("missing flow cookie", err)
		return
	}
	flow, err := auth.DecodeFlow(c.Value)
	if err != nil {
		failed("bad flow cookie", err)
		return
	}
	app = flow.App
	q := r.URL.Query()
	if e := q.Get("error"); e != "" {
		failed("google returned error", nil)
		return
	}
	if !flow.CheckState(q.Get("state")) {
		failed("state mismatch", nil)
		return
	}
	claims, err := a.Google.Exchange(r.Context(), q.Get("code"), flow)
	if err != nil {
		failed("code exchange", err)
		return
	}
	u, err := a.Users.UpsertGoogle(r.Context(), users.GoogleProfile{
		Sub: claims.Sub, Email: claims.Email, Name: claims.Name, Picture: claims.Picture})
	if err != nil {
		failed("upsert user", err)
		return
	}
	if flow.App == auth.AppMobile {
		a.mobileHandoff(w, r, flow, u)
		return
	}
	token, err := a.Sessions.Create(r.Context(), u.ID)
	if err != nil {
		failed("create session", err)
		return
	}
	a.setSessionCookie(w, token)
	a.Log.Info("signed in", "user", u.ID, "role", u.Role, "method", "google")
	http.Redirect(w, r, flow.Redirect, http.StatusFound)
}

func (a *App) devLogin(w http.ResponseWriter, r *http.Request) {
	if !a.Cfg.DevLogin {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	if ok, _ := a.ipLimiter.Allow("dev:" + ClientIP(r)); !ok {
		a.fail(w, r, errRateLimited)
		return
	}
	var in struct {
		Email      string `json:"email"`
		Name       string `json:"name"`
		Client     string `json:"client"`     // "" | web | mobile
		DeviceName string `json:"deviceName"` // mobile only
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Client != "" && in.Client != auth.ClientWeb && in.Client != auth.ClientMobile {
		a.fail(w, r, httpx.Validation("client must be web or mobile."))
		return
	}
	u, err := a.Users.DevLogin(r.Context(), in.Email, in.Name)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Client == auth.ClientMobile {
		a.issueMobileSession(w, r, u, in.DeviceName, "dev")
		return
	}
	token, err := a.Sessions.Create(r.Context(), u.ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.setSessionCookie(w, token)
	a.Log.Info("signed in", "user", u.ID, "role", u.Role, "method", "dev")
	httpx.JSON(w, http.StatusOK, map[string]users.User{"user": u})
}

var errBadCredentials = &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeUnauthorized,
	Message: "Email or password is incorrect."}

// passwordLogin signs in the configured agent with email + password (AGENT_LOGIN_EMAIL /
// AGENT_LOGIN_PASSWORD).
func (a *App) passwordLogin(w http.ResponseWriter, r *http.Request) {
	if !a.Cfg.PasswordLoginEnabled() {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	if ok, _ := a.ipLimiter.Allow("password:" + ClientIP(r)); !ok {
		a.fail(w, r, errRateLimited)
		return
	}
	var in struct {
		Email      string `json:"email"`
		Password   string `json:"password"`
		Client     string `json:"client"`     // "" | web | mobile (team app: token, no cookie)
		DeviceName string `json:"deviceName"` // mobile only
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Client != "" && in.Client != auth.ClientWeb && in.Client != auth.ClientMobile {
		a.fail(w, r, httpx.Validation("client must be web or mobile."))
		return
	}
	if strings.TrimSpace(in.Email) == "" || in.Password == "" {
		a.fail(w, r, httpx.Validation("Enter your email and password."))
		return
	}
	if len(in.Password) > 200 || len(in.Email) > 254 {
		a.fail(w, r, errBadCredentials)
		return
	}
	// Compare both values every time, in constant time, so timing reveals neither.
	emailOK := secretEqual(strings.ToLower(strings.TrimSpace(in.Email)), a.Cfg.AgentLoginEmail)
	passwordOK := secretEqual(in.Password, a.Cfg.AgentLoginPassword)
	if !emailOK || !passwordOK {
		a.Log.Warn("password sign-in rejected", "id", httpx.GetRequestID(r.Context()), "ip", ClientIP(r))
		a.fail(w, r, errBadCredentials)
		return
	}
	u, err := a.Users.PasswordLogin(r.Context(), a.Cfg.AgentLoginEmail)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Client == auth.ClientMobile {
		a.issueMobileSession(w, r, u, in.DeviceName, "password")
		return
	}
	token, err := a.Sessions.Create(r.Context(), u.ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.setSessionCookie(w, token)
	a.Log.Info("signed in", "user", u.ID, "role", u.Role, "method", "password")
	httpx.JSON(w, http.StatusOK, map[string]users.User{"user": u})
}

// secretEqual compares two strings in constant time (hashing first hides the length).
func secretEqual(got, want string) bool {
	g, w := sha256.Sum256([]byte(got)), sha256.Sum256([]byte(want))
	return subtle.ConstantTimeCompare(g[:], w[:]) == 1
}

func (a *App) logout(w http.ResponseWriter, r *http.Request) {
	id, err := a.Sessions.Revoke(r.Context(), auth.SessionToken(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	if id != "" {
		a.Hub.CloseSession(id)
	}
	a.clearCookie(w, auth.CookieName, "/")
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) me(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]users.User{"user": currentUser(r)})
}

// ---- chat (shared) ----

type messagesResponse struct {
	Messages []chat.Message `json:"messages"`
	HasMore  bool           `json:"hasMore"`
}

func (a *App) listMessages(w http.ResponseWriter, r *http.Request, conv chat.Ref) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	q := r.URL.Query()
	msgs, more, err := a.Chat.ListMessages(r.Context(), conv.ID, chat.Page{Before: q.Get("before"), After: q.Get("after"), Limit: limit})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, messagesResponse{Messages: a.forViewer(r, msgs), HasMore: more})
}

func (a *App) send(w http.ResponseWriter, r *http.Request, conv chat.Ref) {
	var in struct {
		Body          string   `json:"body"`
		ClientID      string   `json:"clientId"`
		AttachmentIDs []string `json:"attachmentIds"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	msg, created, err := a.Chat.Send(r.Context(), currentUser(r), conv, in.Body, in.ClientID, in.AttachmentIDs, sentFrom(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	httpx.JSON(w, status, map[string]chat.Message{"message": a.forViewer(r, []chat.Message{msg})[0]})
}

func (a *App) markRead(w http.ResponseWriter, r *http.Request, conv chat.Ref) {
	var in struct {
		MessageID string `json:"messageId"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if err := a.Chat.MarkRead(r.Context(), currentUser(r), conv, in.MessageID); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) chatStatus(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]bool{"agentsOnline": a.Hub.AgentsOnline()})
}

// ---- customer ----

func (a *App) customerConversation(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.CustomerConversation(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]chat.Conversation{"conversation": conv})
}

// withCustomerRef runs fn with the signed-in customer's conversation.
func (a *App) withCustomerRef(fn func(http.ResponseWriter, *http.Request, chat.Ref)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		conv, err := a.Chat.CustomerRef(r.Context(), currentUser(r))
		if err != nil {
			a.fail(w, r, err)
			return
		}
		fn(w, r, conv)
	}
}

func (a *App) customerMessages(w http.ResponseWriter, r *http.Request) {
	a.withCustomerRef(a.listMessages)(w, r)
}

func (a *App) customerSend(w http.ResponseWriter, r *http.Request) { a.withCustomerRef(a.send)(w, r) }

func (a *App) customerRead(w http.ResponseWriter, r *http.Request) {
	a.withCustomerRef(a.markRead)(w, r)
}

// ---- agent ----

type inboxResponse struct {
	Conversations []chat.Conversation `json:"conversations"`
	NextCursor    *string             `json:"nextCursor"`
}

func (a *App) agentConversations(w http.ResponseWriter, r *http.Request) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	q := r.URL.Query()
	convs, next, err := a.Chat.ListInbox(r.Context(), currentUser(r), chat.InboxQuery{
		View: q.Get("view"), Q: q.Get("q"), Cursor: q.Get("cursor"), Limit: limit})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, inboxResponse{Conversations: convs, NextCursor: next})
}

func (a *App) agentCounts(w http.ResponseWriter, r *http.Request) {
	counts, err := a.Chat.Counts(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, counts)
}

func (a *App) agentStats(w http.ResponseWriter, r *http.Request) {
	loc, err := chat.StatsLocation(r.URL.Query().Get("tz"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	stats, err := a.Chat.Stats(r.Context(), loc, time.Now())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, stats)
}

func (a *App) writeConversation(w http.ResponseWriter, r *http.Request, conv chat.Conversation, err error) {
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]chat.Conversation{"conversation": conv})
}

func (a *App) agentConversation(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.Conversation(r.Context(), chi.URLParam(r, "id"))
	a.writeConversation(w, r, conv, err)
}

// optionalID decodes a JSON field that must be present and is a string or null.
type optionalID struct {
	set   bool
	value *string
}

func (o *optionalID) UnmarshalJSON(b []byte) error {
	o.set = true
	return json.Unmarshal(b, &o.value)
}

func (a *App) agentAssign(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AgentID optionalID `json:"agentId"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if !in.AgentID.set {
		a.fail(w, r, httpx.Validation("agentId is required (an agent's id, or null to unassign)."))
		return
	}
	conv, err := a.Chat.Assign(r.Context(), chi.URLParam(r, "id"), in.AgentID.value)
	a.writeConversation(w, r, conv, err)
}

func (a *App) agentClose(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.Close(r.Context(), currentUser(r), chi.URLParam(r, "id"))
	a.writeConversation(w, r, conv, err)
}

func (a *App) agentReopen(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.Reopen(r.Context(), chi.URLParam(r, "id"))
	a.writeConversation(w, r, conv, err)
}

// withAgentRef runs fn with the conversation named by {id} (404 if unknown).
func (a *App) withAgentRef(fn func(http.ResponseWriter, *http.Request, chat.Ref)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		conv, err := a.Chat.ConversationRef(r.Context(), chi.URLParam(r, "id"))
		if err != nil {
			a.fail(w, r, err)
			return
		}
		fn(w, r, conv)
	}
}

func (a *App) agentRead(w http.ResponseWriter, r *http.Request) { a.withAgentRef(a.markRead)(w, r) }

func (a *App) agentMessages(w http.ResponseWriter, r *http.Request) {
	a.withAgentRef(a.listMessages)(w, r)
}

func (a *App) agentSend(w http.ResponseWriter, r *http.Request) { a.withAgentRef(a.send)(w, r) }

func (a *App) agentCustomer(w http.ResponseWriter, r *http.Request) {
	p, err := a.Chat.CustomerProfile(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	tags, err := a.Cashout.Tags(r.Context(), p.ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	pending, err := a.Cashout.Pending(r.Context(), p.ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]customerWithPayout{
		"customer": {CustomerProfile: p, PayoutTags: tags, Cashout: pending}})
}

// agentQuietCustomers lists players who have not written for a while (docs/api/agent-v1.md).
func (a *App) agentQuietCustomers(w http.ResponseWriter, r *http.Request) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	q := r.URL.Query()
	days, err := strconv.Atoi(q.Get("days"))
	if err != nil {
		days = 0 // rejected by the service with the list of valid values
	}
	cs, total, next, err := a.Chat.QuietCustomers(r.Context(),
		chat.QuietQuery{Days: days, Cursor: q.Get("cursor"), Limit: limit}, time.Now())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"customers": cs, "total": total, "nextCursor": next})
}

func (a *App) agentOnlineCustomers(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string][]string{"customerIds": a.Hub.OnlineCustomers()})
}

func (a *App) agentList(w http.ResponseWriter, r *http.Request) {
	agents, err := a.Users.Agents(r.Context(), a.Hub.AgentOnline)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]users.AgentSummary{"agents": agents})
}

func (a *App) supportName() string {
	if a.Cfg.SupportName == "" {
		return chat.DefaultSupportName
	}
	return a.Cfg.SupportName
}

// forViewer hides agents' names from customers.
func (a *App) forViewer(r *http.Request, msgs []chat.Message) []chat.Message {
	if currentUser(r).IsAgent() {
		return msgs
	}
	for i := range msgs {
		msgs[i] = msgs[i].ForCustomer(a.supportName())
	}
	return msgs
}

func (a *App) agentSetNotes(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Nickname  optionalID `json:"nickname"`
		AgentNote optionalID `json:"agentNote"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	var up chat.NotesUpdate
	if in.Nickname.set {
		up.Nickname = &in.Nickname.value
	}
	if in.AgentNote.set {
		up.AgentNote = &in.AgentNote.value
	}
	notes, err := a.Chat.UpdateNotes(r.Context(), currentUser(r), chi.URLParam(r, "id"), up)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]chat.Notes{"notes": notes})
}

func (a *App) customerGetNote(w http.ResponseWriter, r *http.Request) {
	n, err := a.Chat.GetCustomerNote(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, n)
}

func (a *App) customerSetNote(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note *string `json:"note"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	n, err := a.Chat.SetCustomerNote(r.Context(), currentUser(r), in.Note)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, n)
}

func (a *App) agentSetScam(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Flagged *bool   `json:"flagged"`
		Reason  *string `json:"reason"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Flagged == nil {
		a.fail(w, r, httpx.Validation("flagged is required."))
		return
	}
	notes, err := a.Chat.SetScamAlert(r.Context(), currentUser(r), chi.URLParam(r, "id"), *in.Flagged, in.Reason)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]chat.Notes{"notes": notes})
}
