package server

import (
	"net/http"

	"lqz/api/internal/auth"
	"lqz/api/internal/httpx"
	"lqz/api/internal/push"
)

// Push notifications (docs/api/push-v1.md).

// EnablePush turns push on with sender; nil leaves it off. Call before serving.
func (a *App) EnablePush(sender push.Sender) {
	if sender == nil {
		return
	}
	a.Push = push.NewService(a.Pool, sender, a.Cfg.SupportName, a.Log)
	a.Chat.PushDelay = push.Delay
}

// mePushDevice registers the phone of this app session.
func (a *App) mePushDevice(w http.ResponseWriter, r *http.Request) {
	sess := auth.FromContext(r.Context())
	if sess.Client != auth.ClientMobile {
		a.fail(w, r, httpx.ErrForbidden)
		return
	}
	var in struct {
		Token string `json:"token"`
		Sound bool   `json:"sound"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if a.Push.Enabled() {
		if err := a.Push.Register(r.Context(), sess.ID, in.Token, in.Sound); err != nil {
			a.fail(w, r, err)
			return
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"enabled": a.Push.Enabled()})
}

// mePushDeviceDelete stops pushes to the phone of this session.
func (a *App) mePushDeviceDelete(w http.ResponseWriter, r *http.Request) {
	sess := auth.FromContext(r.Context())
	if sess.Client != auth.ClientMobile {
		a.fail(w, r, httpx.ErrForbidden)
		return
	}
	if err := a.Push.Unregister(r.Context(), sess.ID); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
