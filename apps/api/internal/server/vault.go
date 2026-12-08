package server

import (
	"errors"
	"math"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/auth"
	"lqz/api/internal/httpx"
	"lqz/api/internal/vault"
)

// Vault handlers (docs/api/vault-v1.md).

// vaultTokenHeader carries the token from POST /vault/unlock.
const vaultTokenHeader = "X-Vault-Token"

func currentSessionID(r *http.Request) string { return auth.FromContext(r.Context()).ID }

func (a *App) vaultFail(w http.ResponseWriter, r *http.Request, err error) {
	var retry *vault.RetryError
	if errors.As(err, &retry) {
		w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(retry.After.Seconds()))))
		a.fail(w, r, retry.HTTP())
		return
	}
	a.fail(w, r, err)
}

// requireVault lets a request through only with a live token of this session.
func (a *App) requireVault(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := a.Vault.Check(currentSessionID(r), r.Header.Get(vaultTokenHeader)); err != nil {
			a.fail(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func (a *App) agentVaultStatus(w http.ResponseWriter, r *http.Request) {
	st, err := a.Vault.Status(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (a *App) agentVaultSetPin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Pin        string `json:"pin"`
		CurrentPin string `json:"currentPin"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	u, err := a.Vault.SetPin(r.Context(), currentUser(r).ID, currentSessionID(r), in.Pin, in.CurrentPin)
	if err != nil {
		a.vaultFail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, u)
}

func (a *App) agentVaultUnlock(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Pin string `json:"pin"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	u, err := a.Vault.Unlock(r.Context(), currentUser(r).ID, currentSessionID(r), in.Pin)
	if err != nil {
		a.vaultFail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, u)
}

func (a *App) agentVaultLock(w http.ResponseWriter, r *http.Request) {
	a.Vault.Lock(currentSessionID(r), r.Header.Get(vaultTokenHeader))
	w.WriteHeader(http.StatusNoContent)
}

func vaultAgent(r *http.Request) vault.Person {
	u := currentUser(r)
	return vault.Person{ID: u.ID, Name: u.Name}
}

func (a *App) agentVaultNotes(w http.ResponseWriter, r *http.Request) {
	notes, err := a.Vault.Notes(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]vault.Note{"notes": notes})
}

func (a *App) agentVaultCreateNote(w http.ResponseWriter, r *http.Request) {
	var in vault.NoteInput
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	n, err := a.Vault.Create(r.Context(), vaultAgent(r), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]vault.Note{"note": n})
}

func (a *App) agentVaultUpdateNote(w http.ResponseWriter, r *http.Request) {
	var in vault.NoteInput
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	n, err := a.Vault.Update(r.Context(), vaultAgent(r), chi.URLParam(r, "id"), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]vault.Note{"note": n})
}

func (a *App) agentVaultDeleteNote(w http.ResponseWriter, r *http.Request) {
	if err := a.Vault.Delete(r.Context(), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
