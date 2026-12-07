package server

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"lqz/api/internal/chat"
	"lqz/api/internal/httpx"
	"lqz/api/internal/visitors"
)

// Visitors handlers (docs/api/visitors-v1.md).

// recordVisit stores a page view of the website. Public.
func (a *App) recordVisit(w http.ResponseWriter, r *http.Request) {
	// Many phones can share one address (mobile networks), so this is far above one person's use.
	if ok, _ := a.visitLimiter.Allow(ClientIP(r)); !ok {
		a.fail(w, r, httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many requests."))
		return
	}
	var in visitors.View
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if err := a.Visitors.Record(r.Context(), in, r.UserAgent()); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) agentVisitors(w http.ResponseWriter, r *http.Request) {
	loc, err := chat.StatsLocation(r.URL.Query().Get("tz"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	days := visitors.DefaultDays
	if v := r.URL.Query().Get("days"); v != "" {
		if days, err = strconv.Atoi(v); err != nil {
			days = 0 // rejected by the service with the list of valid values
		}
	}
	stats, err := a.Visitors.Stats(r.Context(), loc, days, time.Now())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, stats)
}

// sentFrom tells whether a message request comes from the mobile app or the website.
func sentFrom(r *http.Request) string {
	if strings.HasPrefix(r.Header.Get("X-Client"), "lqz-mobile/") {
		return chat.FromApp
	}
	return chat.FromWeb
}
