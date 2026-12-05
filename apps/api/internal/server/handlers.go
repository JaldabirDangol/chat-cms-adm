package server

import (
	"net/http"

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
	httpx.JSON(w, http.StatusOK, map[string]bool{"google": a.Google != nil, "devLogin": a.Cfg.DevLogin})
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
	flow := auth.NewFlow(r.URL.Query().Get("redirect"))
	// SameSite=Lax: the cookie must accompany the top-level redirect back from Google.
	http.SetCookie(w, &http.Cookie{Name: auth.FlowCookieName, Value: flow.Encode(), Path: "/api/auth/google",
		HttpOnly: true, Secure: a.Cfg.SecureCookies(), SameSite: http.SameSiteLaxMode, MaxAge: int(auth.FlowTTL.Seconds())})
	http.Redirect(w, r, a.Google.AuthCodeURL(flow), http.StatusFound)
}

const authErrorRedirect = "/chat?auth_error=1"

func (a *App) googleCallback(w http.ResponseWriter, r *http.Request) {
	if a.Google == nil {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	failed := func(reason string, err error) {
		a.Log.Warn("google sign-in failed", "id", httpx.GetRequestID(r.Context()), "reason", reason, "err", err)
		http.Redirect(w, r, authErrorRedirect, http.StatusFound)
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
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	u, err := a.Users.DevLogin(r.Context(), in.Email, in.Name)
	if err != nil {
		a.fail(w, r, err)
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

func (a *App) logout(w http.ResponseWriter, r *http.Request) {
	id, err := a.Sessions.Revoke(r.Context(), sessionToken(r))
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

func (a *App) listMessages(w http.ResponseWriter, r *http.Request, conv chat.Conversation) {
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
	httpx.JSON(w, http.StatusOK, messagesResponse{Messages: msgs, HasMore: more})
}

func (a *App) send(w http.ResponseWriter, r *http.Request, conv chat.Conversation) {
	var in struct {
		Body     string `json:"body"`
		ClientID string `json:"clientId"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	msg, created, err := a.Chat.Send(r.Context(), currentUser(r), conv, in.Body, in.ClientID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	httpx.JSON(w, status, map[string]chat.Message{"message": msg})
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

func (a *App) customerMessages(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.CustomerConversation(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.listMessages(w, r, conv)
}

func (a *App) customerSend(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.CustomerConversation(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.send(w, r, conv)
}

// ---- agent ----

func (a *App) agentConversations(w http.ResponseWriter, r *http.Request) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	if limit == 0 {
		limit = chat.DefaultLimit
	}
	if limit > chat.MaxLimit {
		a.fail(w, r, httpx.Validation("limit must be between 1 and %d.", chat.MaxLimit))
		return
	}
	convs, err := a.Chat.ListConversations(r.Context(), limit)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]chat.Conversation{"conversations": convs})
}

func (a *App) agentMessages(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.Conversation(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.listMessages(w, r, conv)
}

func (a *App) agentSend(w http.ResponseWriter, r *http.Request) {
	conv, err := a.Chat.Conversation(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.send(w, r, conv)
}
