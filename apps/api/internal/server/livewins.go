package server

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/auth"
	"lqz/api/internal/httpx"
	"lqz/api/internal/livewins"
)

// Live wins handlers (docs/api/live-wins-v1.md).

func (a *App) publicLiveWins(w http.ResponseWriter, r *http.Request) {
	// Public, but a session adds the players' pictures.
	_, err := a.Sessions.Lookup(r.Context(), auth.SessionToken(r))
	if err != nil && !errors.Is(err, auth.ErrNoSession) {
		a.fail(w, r, err)
		return
	}
	on, wins, err := a.LiveWins.Public(r.Context(), err == nil)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"enabled": on, "wins": wins})
}

func (a *App) agentLiveWins(w http.ResponseWriter, r *http.Request) {
	wins, err := a.LiveWins.List(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]livewins.AgentWin{"wins": wins})
}

func (a *App) agentCreateLiveWin(w http.ResponseWriter, r *http.Request) {
	var in livewins.Input
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	win, err := a.LiveWins.Create(r.Context(), currentUser(r), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]livewins.AgentWin{"win": win})
}

func (a *App) agentDeleteLiveWin(w http.ResponseWriter, r *http.Request) {
	if err := a.LiveWins.Delete(r.Context(), currentUser(r), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
