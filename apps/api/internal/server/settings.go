package server

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/httpx"
	"lqz/api/internal/settings"
	"lqz/api/internal/users"
)

// Settings and customer picker handlers (docs/api/settings-v1.md, docs/api/agent-v1.md).

func (a *App) agentSettings(w http.ResponseWriter, r *http.Request) {
	s, err := a.Settings.Get(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]settings.Settings{"settings": s})
}

func (a *App) agentSetChatRetention(w http.ResponseWriter, r *http.Request) {
	// Months is decoded by hand so a wrong type ("12") is a 422 like any other wrong value
	// (docs/api/settings-v1.md), not a 400 from the JSON decoder.
	var in struct {
		Months json.RawMessage `json:"months"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	var months *int
	if len(in.Months) > 0 && string(in.Months) != "null" {
		var m int
		if err := json.Unmarshal(in.Months, &m); err != nil {
			a.fail(w, r, httpx.Validation("months must be 3, 6, 12, 24 or null."))
			return
		}
		months = &m
	}
	s, err := a.Settings.SetChatRetention(r.Context(), currentUser(r), months)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]settings.Settings{"settings": s})
}

func (a *App) agentSetLiveWinsBanner(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Enabled *bool `json:"enabled"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if in.Enabled == nil {
		a.fail(w, r, httpx.Validation("enabled must be true or false."))
		return
	}
	s, err := a.Settings.SetLiveWinsBanner(r.Context(), currentUser(r), *in.Enabled)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]settings.Settings{"settings": s})
}

func (a *App) agentSearchCustomers(w http.ResponseWriter, r *http.Request) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	cs, err := a.Users.SearchCustomers(r.Context(), r.URL.Query().Get("q"), limit)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]users.CustomerSummary{"customers": cs})
}

func (a *App) galleryAudiencePhoto(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Audience    string   `json:"audience"`
		CustomerIDs []string `json:"customerIds"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	p, err := a.Gallery.SetAudience(r.Context(), chi.URLParam(r, "id"), in.Audience, in.CustomerIDs)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"photo": p})
}
