package server

import (
	"context"
	"net/http"
	"testing"
	"time"

	"lqz/api/internal/gallery"
	"lqz/api/internal/settings"
	"lqz/api/internal/users"
)

// Tests for docs/api/settings-v1.md, the gallery audience (docs/api/gallery-v1.md) and the
// customer picker (docs/api/agent-v1.md).

func TestGalleryAudience(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	alice := e.login("alice@example.com", "Alice")
	bob := e.login("bob@example.com", "Bob")
	ca := agent.category("CA")
	_, public, _ := agent.galleryUpload(ca.ID, pngFile(t))
	_, private, _ := agent.galleryUpload(ca.ID, pngFile(t))
	if public.Audience != gallery.AudienceAll || public.Viewers != nil {
		t.Fatalf("new photo audience: %+v", public)
	}
	path := "/api/agent/gallery/photos/" + private.ID + "/audience"

	// Only Alice may see the private photo.
	var out struct{ Photo gallery.Photo }
	if st := agent.call("POST", path, map[string]any{"audience": "selected", "customerIds": []string{alice.user.ID}}, &out); st != 200 ||
		out.Photo.Audience != "selected" || len(out.Photo.Viewers) != 1 || out.Photo.Viewers[0].Email != "alice@example.com" {
		t.Fatalf("set selected: %d %+v", st, out.Photo)
	}

	visible := func(c *client) (ids map[string]bool, count int, file int) {
		var page galleryPage
		c.call("GET", "/api/gallery/photos", nil, &page)
		ids = map[string]bool{}
		for _, p := range page.Photos {
			ids[p.ID] = true
			if p.Viewers != nil && !c.user.IsAgent() {
				t.Errorf("viewers leaked to a customer: %+v", p)
			}
		}
		var list galleryList
		c.call("GET", "/api/gallery", nil, &list)
		resp, _ := c.request("GET", private.URL, nil, nil)
		return ids, list.Categories[0].PhotoCount, resp.StatusCode
	}
	if ids, n, st := visible(alice); !ids[private.ID] || !ids[public.ID] || n != 2 || st != http.StatusOK {
		t.Errorf("alice: %v %d %d", ids, n, st)
	}
	if ids, n, st := visible(bob); ids[private.ID] || !ids[public.ID] || n != 1 || st != http.StatusNotFound {
		t.Errorf("bob: %v %d %d", ids, n, st)
	}
	if ids, n, st := visible(agent); !ids[private.ID] || n != 2 || st != http.StatusOK {
		t.Errorf("agent: %v %d %d", ids, n, st)
	}
	var page galleryPage
	agent.call("GET", "/api/gallery/photos", nil, &page)
	for _, p := range page.Photos {
		if p.ID == private.ID && len(p.Viewers) != 1 {
			t.Errorf("agent sees viewers: %+v", p)
		}
	}

	// Editing the caption keeps the audience and returns the viewers.
	var cap struct{ Photo gallery.Photo }
	agent.call("POST", "/api/agent/gallery/photos/"+private.ID+"/caption", map[string]any{"caption": "VIP"}, &cap)
	if cap.Photo.Audience != "selected" || len(cap.Photo.Viewers) != 1 {
		t.Errorf("caption keeps audience: %+v", cap.Photo)
	}

	// Invalid audiences.
	for name, body := range map[string]map[string]any{
		"unknown audience": {"audience": "vip"},
		"selected, empty":  {"audience": "selected", "customerIds": []string{}},
		"all with ids":     {"audience": "all", "customerIds": []string{alice.user.ID}},
		"duplicate":        {"audience": "selected", "customerIds": []string{alice.user.ID, alice.user.ID}},
		"agent as viewer":  {"audience": "selected", "customerIds": []string{agent.user.ID}},
		"unknown user":     {"audience": "selected", "customerIds": []string{"00000000-0000-4000-8000-000000000000"}},
		"not a uuid":       {"audience": "selected", "customerIds": []string{"nope"}},
	} {
		if st, code := agent.errCode("POST", path, body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/photos/00000000-0000-4000-8000-000000000000/audience", map[string]any{"audience": "all"}); st != 404 {
		t.Errorf("unknown photo: %d", st)
	}
	if st, _ := alice.errCode("POST", path, map[string]any{"audience": "all"}); st != 403 {
		t.Errorf("customer sets audience: %d", st)
	}

	// Back to everyone: Bob sees it again and the list is cleared ("viewers" is then left
	// out of the JSON, so decode into a fresh value).
	out.Photo.Viewers = nil
	if st := agent.call("POST", path, map[string]any{"audience": "all"}, &out); st != 200 || out.Photo.Audience != "all" || out.Photo.Viewers != nil {
		t.Fatalf("set all: %d %+v", st, out.Photo)
	}
	if ids, _, st := visible(bob); !ids[private.ID] || st != 200 {
		t.Errorf("bob after all: %v %d", ids, st)
	}
}

func TestSearchCustomers(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	e.login("alice@example.com", "Alice Smith")
	bob := e.login("bob_100%@example.com", "Bob")

	search := func(q string) []users.CustomerSummary {
		var out struct{ Customers []users.CustomerSummary }
		if st := agent.call("GET", "/api/agent/customers?q="+q, nil, &out); st != 200 {
			t.Fatalf("search %q: %d", q, st)
		}
		return out.Customers
	}
	if cs := search("SMITH"); len(cs) != 1 || cs[0].Name != "Alice Smith" {
		t.Errorf("by name: %+v", cs)
	}
	if cs := search("100%25"); len(cs) != 1 || cs[0].Email != "bob_100%@example.com" {
		t.Errorf("percent is literal: %+v", cs)
	}
	if cs := search("lqz.test"); len(cs) != 0 {
		t.Errorf("agents are not customers: %+v", cs)
	}
	if cs := search(""); len(cs) != 2 || cs[0].ID != bob.user.ID {
		t.Errorf("empty q, newest first: %+v", cs)
	}
	if st, _ := agent.errCode("GET", "/api/agent/customers?limit=51", nil); st != 422 {
		t.Errorf("limit: %d", st)
	}
	if st, _ := bob.errCode("GET", "/api/agent/customers", nil); st != 403 {
		t.Errorf("customer searches: %d", st)
	}
}

func TestChatRetention(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	cust := e.login("cust@example.com", "Cust")

	var out struct{ Settings settings.Settings }
	if st := agent.call("GET", "/api/agent/settings", nil, &out); st != 200 || out.Settings.ChatRetentionMonths != nil || out.Settings.UpdatedBy != nil {
		t.Fatalf("default settings: %d %+v", st, out.Settings)
	}
	for _, bad := range []any{0, 1, 5, 36, -12, "12"} {
		if st, code := agent.errCode("POST", "/api/agent/settings/chat-retention", map[string]any{"months": bad}); st != 422 || code != "validation" {
			t.Errorf("months %v: %d %s", bad, st, code)
		}
	}
	if st, _ := cust.errCode("POST", "/api/agent/settings/chat-retention", map[string]any{"months": 12}); st != 403 {
		t.Errorf("customer changes settings: %d", st)
	}

	// Three messages: one old with an image, one old text, one recent.
	_, att, _ := cust.upload("old.png", pngFile(t))
	_, oldImg, _ := cust.sendWith(customerMsgs, "old with image", att.ID)
	_, oldText := cust.send(customerMsgs, "old text")
	_, recent := cust.send(customerMsgs, "recent")
	ctx := context.Background()
	if _, err := e.app.Pool.Exec(ctx, `UPDATE messages SET created_at = now() - interval '13 months' WHERE id = ANY($1)`,
		[]string{oldImg.ID, oldText.ID}); err != nil {
		t.Fatal(err)
	}

	// Off: nothing is deleted.
	if n, err := e.app.Settings.PurgeExpired(ctx, time.Now()); err != nil || n != 0 {
		t.Fatalf("purge while off: %d %v", n, err)
	}

	if st := agent.call("POST", "/api/agent/settings/chat-retention", map[string]any{"months": 12}, &out); st != 200 ||
		out.Settings.ChatRetentionMonths == nil || *out.Settings.ChatRetentionMonths != 12 ||
		out.Settings.UpdatedBy == nil || out.Settings.UpdatedBy.ID != agent.user.ID || out.Settings.UpdatedAt == nil {
		t.Fatalf("set 12: %d %+v", st, out.Settings)
	}
	if n, err := e.app.Settings.PurgeExpired(ctx, time.Now()); err != nil || n != 2 {
		t.Fatalf("purge: %d %v", n, err)
	}
	pg := cust.page(customerMsgs)
	if len(pg.Messages) != 1 || pg.Messages[0].ID != recent.ID {
		t.Fatalf("after purge: %+v", pg.Messages)
	}
	if resp, _ := cust.request("GET", att.URL, nil, nil); resp.StatusCode != 404 {
		t.Errorf("deleted attachment still served: %d", resp.StatusCode)
	}
	if _, err := e.app.Store.Open(att.ID); err == nil {
		t.Errorf("attachment file still stored")
	}

	// Off again.
	if st := agent.call("POST", "/api/agent/settings/chat-retention", map[string]any{"months": nil}, &out); st != 200 || out.Settings.ChatRetentionMonths != nil {
		t.Fatalf("set off: %d %+v", st, out.Settings)
	}
}

func TestRetentionCutoff(t *testing.T) {
	now := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)
	if got := settings.Cutoff(now, 12); !got.Equal(time.Date(2025, 12, 6, 10, 0, 0, 0, time.UTC)) {
		t.Errorf("12 months: %v", got)
	}
	if got := settings.Cutoff(now, 3); !got.Equal(time.Date(2026, 9, 6, 10, 0, 0, 0, time.UTC)) {
		t.Errorf("3 months: %v", got)
	}
}
