package server

import (
	"context"
	"errors"
	"net/http"
	"net/url"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/account"
	"lqz/api/internal/auth"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

// Mobile app endpoints (docs/api/chat-v1.md "Auth endpoints", docs/api/profile-v1.md).

var errHandoff = &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeUnauthorized,
	Message: "Sign-in expired. Please try again."}

// mobileHandoff finishes a Google sign-in started by the customer app: no cookie, a
// single-use code bound to the app's PKCE challenge, and a redirect into the app.
func (a *App) mobileHandoff(w http.ResponseWriter, r *http.Request, flow auth.Flow, u users.User) {
	code, err := a.Handoffs.Create(r.Context(), u.ID, flow.Challenge)
	if err != nil {
		a.Log.Warn("google sign-in failed", "id", httpx.GetRequestID(r.Context()), "reason", "create handoff", "app", flow.App, "err", err)
		http.Redirect(w, r, auth.AuthErrorRedirect(flow.App), http.StatusFound)
		return
	}
	a.Log.Info("signed in", "user", u.ID, "role", u.Role, "method", "google", "client", auth.ClientMobile)
	http.Redirect(w, r, auth.MobileCallbackURL+"?code="+url.QueryEscape(code), http.StatusFound)
}

// mobileExchange trades a handoff code + PKCE verifier for a mobile session token. The token
// is returned in the body only, never as a cookie: the app's WebSocket would send a stored
// cookie and turn its bearer-only handshake into a cookie one.
func (a *App) mobileExchange(w http.ResponseWriter, r *http.Request) {
	if ok, _ := a.ipLimiter.Allow("exchange:" + ClientIP(r)); !ok {
		a.fail(w, r, errRateLimited)
		return
	}
	var in struct {
		Code       string `json:"code"`
		Verifier   string `json:"verifier"`
		DeviceName string `json:"deviceName"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if !auth.ValidVerifier(in.Verifier) {
		a.fail(w, r, httpx.Validation("verifier must be 43–128 characters of A–Z a–z 0–9 - . _ ~."))
		return
	}
	userID, err := a.Handoffs.Take(r.Context(), in.Code, in.Verifier)
	if errors.Is(err, auth.ErrHandoff) {
		a.fail(w, r, errHandoff)
		return
	}
	if err != nil {
		a.fail(w, r, err)
		return
	}
	u, err := a.Users.Get(r.Context(), userID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.issueMobileSession(w, r, u, in.DeviceName, "google")
}

// issueMobileSession creates a sliding mobile session and returns { token, user }.
func (a *App) issueMobileSession(w http.ResponseWriter, r *http.Request, u users.User, deviceName, method string) {
	token, err := a.Sessions.CreateMobile(r.Context(), u.ID, deviceName)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.Log.Info("mobile session created", "user", u.ID, "role", u.Role, "method", method)
	httpx.JSON(w, http.StatusOK, map[string]any{"token": token, "user": u})
}

// appConfig tells the apps the oldest versions still accepted and where the customer app
// can be downloaded (the team APK link is never public).
func (a *App) appConfig(w http.ResponseWriter, r *http.Request) {
	v := a.Versions.Get(r.Context())
	var download *string
	if v.CustomerDownload != "" {
		download = &v.CustomerDownload
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	httpx.JSON(w, http.StatusOK, map[string]any{
		"minVersion": map[string]string{"customer": v.MinCustomer, "team": v.MinTeam},
		"download":   map[string]*string{"customer": download},
	})
}

// meDelete deletes the signed-in customer's account (agents 403).
func (a *App) meDelete(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != users.RoleCustomer {
		a.fail(w, r, httpx.ErrForbidden)
		return
	}
	var in struct {
		Confirm any `json:"confirm"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Confirm != true {
		a.fail(w, r, httpx.Validation(`Send {"confirm": true} to delete the account.`))
		return
	}
	if err := a.Account.DeleteCustomer(r.Context(), u.ID); err != nil {
		if errors.Is(err, account.ErrNotCustomer) {
			err = httpx.ErrForbidden
		}
		a.fail(w, r, err)
		return
	}
	a.clearCookie(w, auth.CookieName, "/")
	w.WriteHeader(http.StatusNoContent)
}

// meSessions lists the signed-in user's active sessions (signed-in devices).
func (a *App) meSessions(w http.ResponseWriter, r *http.Request) {
	sess := auth.FromContext(r.Context())
	list, err := a.Sessions.List(r.Context(), sess.User.ID, sess.ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"sessions": list})
}

// meRevokeSession signs one of the user's sessions out and closes its sockets.
func (a *App) meRevokeSession(w http.ResponseWriter, r *http.Request) {
	sess := auth.FromContext(r.Context())
	id := chi.URLParam(r, "id")
	if !httpx.IsUUID(id) {
		a.fail(w, r, httpx.ErrNotFound)
		return
	}
	if err := a.Sessions.RevokeOwn(r.Context(), sess.User.ID, id); err != nil {
		if errors.Is(err, auth.ErrNoSession) {
			err = httpx.ErrNotFound
		}
		a.fail(w, r, err)
		return
	}
	a.Hub.CloseSession(id)
	if id == sess.ID {
		a.clearCookie(w, auth.CookieName, "/")
	}
	w.WriteHeader(http.StatusNoContent)
}

// SyncAgentLogin signs out every device of the agent login when its email or password
// changed since the last start (docs/api/profile-v1.md). Call once at start-up.
func (a *App) SyncAgentLogin(ctx context.Context) error {
	email, password := "", ""
	if a.Cfg.PasswordLoginEnabled() {
		email, password = a.Cfg.AgentLoginEmail, a.Cfg.AgentLoginPassword
	}
	revoked, err := a.Sessions.SyncAgentLogin(ctx, email, password)
	if err != nil {
		return err
	}
	for _, id := range revoked {
		a.Hub.CloseSession(id)
	}
	if len(revoked) > 0 {
		a.Log.Warn("agent login changed: its sessions were signed out", "sessions", len(revoked))
	}
	return nil
}
