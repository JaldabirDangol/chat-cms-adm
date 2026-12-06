package server

import (
	"strings"
	"testing"

	"lqz/api/internal/livewins"
	"lqz/api/internal/settings"
)

// Tests for docs/api/live-wins-v1.md.

func TestLiveWins(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	alice := e.login("alice@example.com", "Alice")
	anon := e.anon()

	type public struct {
		Enabled bool
		Wins    []livewins.Win
	}
	publicWins := func() public {
		t.Helper()
		var out public
		resp, _ := anon.request("GET", "/api/live-wins", nil, nil)
		if cc := resp.Header.Get("Cache-Control"); cc != "no-store" {
			t.Errorf("cache-control: %q", cc)
		}
		if st := anon.call("GET", "/api/live-wins", nil, &out); st != 200 {
			t.Fatalf("public: %d", st)
		}
		return out
	}

	// Off by default, nothing public.
	var s struct{ Settings settings.Settings }
	agent.call("GET", "/api/agent/settings", nil, &s)
	if s.Settings.LiveWinsBanner {
		t.Fatal("banner on by default")
	}

	// Add: whitespace collapses, creator is returned to agents.
	var created struct{ Win livewins.AgentWin }
	if st := agent.call("POST", "/api/agent/live-wins", map[string]string{
		"player": "  R***a \n", "game": "Royal   Ace", "amount": "Rs 5,000",
	}, &created); st != 201 || created.Win.Player != "R***a" || created.Win.Game != "Royal Ace" ||
		created.Win.CreatedBy == nil || created.Win.CreatedBy.Name != "Agent" {
		t.Fatalf("create: %d %+v", st, created.Win)
	}
	var second struct{ Win livewins.AgentWin }
	agent.call("POST", "/api/agent/live-wins", map[string]string{"player": "Bee", "game": "Neon Reef", "amount": "$40"}, &second)

	if p := publicWins(); p.Enabled || len(p.Wins) != 0 {
		t.Errorf("off: %+v", p)
	}

	// Turn on: newest first, no creator in the public payload.
	if st := agent.call("POST", "/api/agent/settings/live-wins-banner", map[string]any{"enabled": true}, &s); st != 200 ||
		!s.Settings.LiveWinsBanner || s.Settings.UpdatedBy == nil {
		t.Fatalf("enable: %d %+v", st, s.Settings)
	}
	if p := publicWins(); !p.Enabled || len(p.Wins) != 2 || p.Wins[0].ID != second.Win.ID {
		t.Errorf("on: %+v", p)
	}
	_, raw := anon.request("GET", "/api/live-wins", nil, nil)
	if strings.Contains(string(raw), "createdBy") {
		t.Errorf("creator leaked: %s", raw)
	}

	// Agent list.
	var list struct{ Wins []livewins.AgentWin }
	if st := agent.call("GET", "/api/agent/live-wins", nil, &list); st != 200 || len(list.Wins) != 2 {
		t.Fatalf("agent list: %d %+v", st, list.Wins)
	}

	// Validation.
	for name, body := range map[string]map[string]any{
		"blank player":   {"player": "  ", "game": "G", "amount": "1"},
		"long player":    {"player": strings.Repeat("a", 41), "game": "G", "amount": "1"},
		"long game":      {"player": "P", "game": strings.Repeat("g", 61), "amount": "1"},
		"long amount":    {"player": "P", "game": "G", "amount": strings.Repeat("9", 31)},
		"missing amount": {"player": "P", "game": "G"},
		"control char":   {"player": "P\x00", "game": "G", "amount": "1"},
	} {
		if st, code := agent.errCode("POST", "/api/agent/live-wins", body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := agent.errCode("POST", "/api/agent/settings/live-wins-banner", map[string]any{}); st != 422 {
		t.Errorf("enabled missing: %d", st)
	}

	// Authorization.
	if st, _ := alice.errCode("POST", "/api/agent/live-wins", map[string]any{"player": "P", "game": "G", "amount": "1"}); st != 403 {
		t.Errorf("customer adds: %d", st)
	}
	if st, _ := alice.errCode("POST", "/api/agent/settings/live-wins-banner", map[string]any{"enabled": false}); st != 403 {
		t.Errorf("customer toggles: %d", st)
	}
	if st, _ := anon.errCode("GET", "/api/agent/live-wins", nil); st != 401 {
		t.Errorf("anon lists: %d", st)
	}
	if st, _ := alice.errCode("POST", "/api/agent/live-wins/"+created.Win.ID+"/delete", nil); st != 403 {
		t.Errorf("customer deletes: %d", st)
	}

	// Delete.
	if st := agent.call("POST", "/api/agent/live-wins/"+created.Win.ID+"/delete", nil, nil); st != 204 {
		t.Fatalf("delete: %d", st)
	}
	for _, id := range []string{created.Win.ID, "00000000-0000-4000-8000-000000000000", "nope"} {
		if st, _ := agent.errCode("POST", "/api/agent/live-wins/"+id+"/delete", nil); st != 404 {
			t.Errorf("delete %s: %d", id, st)
		}
	}
	if p := publicWins(); len(p.Wins) != 1 || p.Wins[0].ID != second.Win.ID {
		t.Errorf("after delete: %+v", p)
	}

	// Off again hides everything.
	agent.call("POST", "/api/agent/settings/live-wins-banner", map[string]any{"enabled": false}, &s)
	if p := publicWins(); p.Enabled || len(p.Wins) != 0 {
		t.Errorf("off again: %+v", p)
	}
}
