package server

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"

	"lqz/api/internal/cashout"
)

// tagPost posts name (and optionally an image, removeImage) to /api/me/payout-tags[/id].
func (c *client) tagPost(id, name string, img []byte, removeImage bool) (int, *cashout.PayoutTag, string) {
	c.e.t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("name", name)
	if removeImage {
		_ = mw.WriteField("removeImage", "true")
	}
	if img != nil {
		fw, _ := mw.CreateFormFile("file", "qr.png")
		fw.Write(img)
	}
	mw.Close()
	path := "/api/me/payout-tags"
	if id != "" {
		path += "/" + id
	}
	req, _ := http.NewRequest("POST", c.e.srv.URL+path, &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", testOrigin)
	resp, err := c.hc.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out struct {
		PayoutTag *cashout.PayoutTag
		Error     struct{ Code string }
	}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out.PayoutTag, out.Error.Code
}

func (c *client) tags() []cashout.PayoutTag {
	c.e.t.Helper()
	var got struct{ PayoutTags []cashout.PayoutTag }
	if st := c.call("GET", "/api/me/payout-tags", nil, &got); st != 200 {
		c.e.t.Fatalf("list tags: %d", st)
	}
	return got.PayoutTags
}

func TestPayoutTags(t *testing.T) {
	e := newEnv(t)
	cust := e.login("cust@example.com", "Cust")
	other := e.login("other@example.com", "Other")
	agent := e.login("agent@lqz.test", "Agent")

	if n := len(cust.tags()); n != 0 {
		t.Fatalf("empty: %d", n)
	}
	if st, _, _ := cust.tagPost("", "   ", nil, false); st != 422 {
		t.Errorf("blank name: %d", st)
	}
	if st, _, _ := cust.tagPost("", strings.Repeat("x", 61), nil, false); st != 422 {
		t.Errorf("long name: %d", st)
	}
	if st, _, _ := cust.tagPost("", "$tag", []byte("not an image"), false); st != 422 {
		t.Errorf("not an image: %d", st)
	}
	if st, _, _ := agent.tagPost("", "$x", nil, false); st != 403 {
		t.Errorf("agent add: %d", st)
	}

	st, tag, _ := cust.tagPost("", " $lucky ", pngFile(t), false)
	if st != 201 || tag == nil || tag.ID == "" || tag.Name != "$lucky" || tag.ImageURL == nil ||
		!strings.HasPrefix(*tag.ImageURL, "/api/payout-tags/") {
		t.Fatalf("add: %d %+v", st, tag)
	}
	img := *tag.ImageURL
	if st, cc, b := cust.fetch(img); st != 200 || !strings.Contains(cc, "immutable") || len(b) == 0 {
		t.Fatalf("owner fetch: %d %q", st, cc)
	}
	if st, _, _ := agent.fetch(img); st != 200 {
		t.Errorf("agent fetch: %d", st)
	}
	if st, _, _ := other.fetch(img); st != 404 {
		t.Errorf("other customer fetch: %d", st)
	}

	// A second tag, without an image; the list keeps the order.
	st, second, _ := cust.tagPost("", "Venmo @me", nil, false)
	if st != 201 || second.ImageURL != nil {
		t.Fatalf("second: %d %+v", st, second)
	}
	if l := cust.tags(); len(l) != 2 || l[0].ID != tag.ID || l[1].ID != second.ID {
		t.Fatalf("list: %+v", l)
	}

	// Other players can neither change nor delete it.
	if st, _, _ := other.tagPost(tag.ID, "mine now", nil, false); st != 404 {
		t.Errorf("other update: %d", st)
	}
	other.call("POST", "/api/me/payout-tags/"+tag.ID+"/delete", nil, nil)
	if len(cust.tags()) != 2 {
		t.Fatalf("other player deleted a tag")
	}

	// Renaming keeps the image; replacing swaps it and deletes the old file; removing drops it.
	st, tag2, _ := cust.tagPost(tag.ID, "$lucky2", nil, false)
	if st != 200 || tag2.ImageURL == nil || *tag2.ImageURL != img || tag2.Name != "$lucky2" {
		t.Fatalf("rename: %d %+v", st, tag2)
	}
	st, tag2, _ = cust.tagPost(tag.ID, "$lucky2", pngFile(t), false)
	if st != 200 || tag2.ImageURL == nil || *tag2.ImageURL == img {
		t.Fatalf("replace: %d %+v", st, tag2)
	}
	if st, _, _ := cust.fetch(img); st != 404 {
		t.Errorf("old image still served: %d", st)
	}
	st, tag2, _ = cust.tagPost(tag.ID, "$lucky2", nil, true)
	if st != 200 || tag2.ImageURL != nil {
		t.Fatalf("remove image: %d %+v", st, tag2)
	}

	// Limit: five tags.
	for i := 0; i < cashout.MaxTags-2; i++ {
		if st, _, _ := cust.tagPost("", "t", nil, false); st != 201 {
			t.Fatalf("tag %d: %d", i+3, st)
		}
	}
	if st, _, code := cust.tagPost("", "one too many", nil, false); st != 409 || code != "conflict" {
		t.Errorf("sixth: %d %s", st, code)
	}

	// Agents see them all on the customer; delete removes one.
	me := cust.conversation()
	var prof struct {
		Customer struct{ PayoutTags []cashout.PayoutTag }
	}
	if st := agent.call("GET", "/api/agent/customers/"+me.Customer.ID, nil, &prof); st != 200 ||
		len(prof.Customer.PayoutTags) != cashout.MaxTags || prof.Customer.PayoutTags[0].Name != "$lucky2" {
		t.Fatalf("profile: %d %+v", st, prof)
	}
	if st := cust.call("POST", "/api/me/payout-tags/"+second.ID+"/delete", nil, nil); st != 204 {
		t.Fatalf("delete: %d", st)
	}
	if st := cust.call("POST", "/api/me/payout-tags/"+second.ID+"/delete", nil, nil); st != 204 {
		t.Errorf("delete twice: %d", st)
	}
	if n := len(cust.tags()); n != cashout.MaxTags-1 {
		t.Errorf("after delete: %d", n)
	}
}

func TestCashouts(t *testing.T) {
	e := newEnv(t)
	cust := e.login("cust@example.com", "Cust")
	cust2 := e.login("cust2@example.com", "Cust Two")
	agent := e.login("agent@lqz.test", "Agent")
	c1, c2 := cust.conversation().Customer.ID, cust2.conversation().Customer.ID
	cust.tagPost("", "$one", nil, false)
	cust.tagPost("", "Venmo", nil, false)

	type list struct {
		Cashouts     []cashout.Cashout
		PendingCount int
	}
	var l list
	if st := agent.call("GET", "/api/agent/cashouts", nil, &l); st != 200 || len(l.Cashouts) != 0 || l.PendingCount != 0 {
		t.Fatalf("empty: %d %+v", st, l)
	}
	if st := cust.call("GET", "/api/agent/cashouts", nil, nil); st != 403 {
		t.Errorf("customer list: %d", st)
	}
	for _, body := range []map[string]any{
		{"customerId": c1, "amountCents": 0},
		{"customerId": c1, "amountCents": -5},
		{"customerId": c1, "amountCents": cashout.MaxAmountCents + 1},
		{"customerId": c1, "amountCents": 100, "note": strings.Repeat("n", 501)},
	} {
		if st, _ := agent.errCode("POST", "/api/agent/cashouts", body); st != 422 {
			t.Errorf("%v: %d", body, st)
		}
	}
	if st, _ := agent.errCode("POST", "/api/agent/cashouts", map[string]any{
		"customerId": "00000000-0000-4000-8000-000000000000", "amountCents": 100}); st != 404 {
		t.Errorf("unknown customer: %d", st)
	}

	var made struct{ Cashout cashout.Cashout }
	if st := agent.call("POST", "/api/agent/cashouts", map[string]any{
		"customerId": c1, "amountCents": 2550, "note": " by tag "}, &made); st != 201 {
		t.Fatalf("create: %d", st)
	}
	c := made.Cashout
	if c.Status != "pending" || c.AmountCents != 2550 || c.Note == nil || *c.Note != "by tag" ||
		c.Customer.ID != c1 || len(c.Customer.PayoutTags) != 2 || c.Customer.PayoutTags[0].Name != "$one" ||
		c.ConversationID == nil || c.CreatedBy == nil || c.CreatedBy.Name != "Agent" {
		t.Fatalf("cashout: %+v", c)
	}
	if st, code := agent.errCode("POST", "/api/agent/cashouts", map[string]any{"customerId": c1, "amountCents": 100}); st != 409 || code != "conflict" {
		t.Errorf("second pending: %d %s", st, code)
	}
	agent.call("POST", "/api/agent/cashouts", map[string]any{"customerId": c2, "amountCents": 100}, nil)

	var prof struct {
		Customer struct{ Cashout *cashout.Cashout }
	}
	if st := agent.call("GET", "/api/agent/customers/"+c1, nil, &prof); st != 200 || prof.Customer.Cashout == nil ||
		prof.Customer.Cashout.ID != c.ID {
		t.Fatalf("profile cashout: %d %+v", st, prof)
	}

	agent.call("GET", "/api/agent/cashouts", nil, &l)
	if len(l.Cashouts) != 2 || l.PendingCount != 2 || l.Cashouts[0].ID != c.ID {
		t.Fatalf("pending list (oldest first): %+v", l)
	}

	var cleared struct{ Cashout cashout.Cashout }
	if st := agent.call("POST", "/api/agent/cashouts/"+c.ID+"/clear", nil, &cleared); st != 200 ||
		cleared.Cashout.Status != "cleared" || cleared.Cashout.ClearedAt == nil || cleared.Cashout.ClearedBy == nil {
		t.Fatalf("clear: %d %+v", st, cleared)
	}
	at := *cleared.Cashout.ClearedAt
	agent.call("POST", "/api/agent/cashouts/"+c.ID+"/clear", nil, &cleared)
	if !cleared.Cashout.ClearedAt.Equal(at) {
		t.Errorf("clearing twice changed the time")
	}
	if st := agent.call("POST", "/api/agent/cashouts/00000000-0000-4000-8000-000000000000/clear", nil, nil); st != 404 {
		t.Errorf("clear unknown: %d", st)
	}
	agent.call("GET", "/api/agent/cashouts", nil, &l)
	if len(l.Cashouts) != 1 || l.PendingCount != 1 || l.Cashouts[0].Customer.ID != c2 {
		t.Fatalf("pending after clear: %+v", l)
	}
	agent.call("GET", "/api/agent/cashouts?status=cleared", nil, &l)
	if len(l.Cashouts) != 1 || l.Cashouts[0].ID != c.ID || l.PendingCount != 1 {
		t.Fatalf("cleared list: %+v", l)
	}
	if st, _ := agent.errCode("GET", "/api/agent/cashouts?status=nope", nil); st != 422 {
		t.Errorf("bad status: %d", st)
	}
	// Cleared, so the player can be put in cashout again.
	if st := agent.call("POST", "/api/agent/cashouts", map[string]any{"customerId": c1, "amountCents": 100}, nil); st != 201 {
		t.Errorf("again after clear: %d", st)
	}
}

func TestAccountDeletionRemovesTagAndCashout(t *testing.T) {
	e := newEnv(t)
	cust := e.login("cust@example.com", "Cust")
	agent := e.login("agent@lqz.test", "Agent")
	id := cust.conversation().Customer.ID
	_, tag, _ := cust.tagPost("", "$gone", pngFile(t), false)
	agent.call("POST", "/api/agent/cashouts", map[string]any{"customerId": id, "amountCents": 500}, nil)

	if st := cust.call("POST", "/api/me/delete", map[string]any{"confirm": true}, nil); st != 204 {
		t.Fatalf("delete account: %d", st)
	}
	if st, _, _ := agent.fetch(*tag.ImageURL); st != 404 {
		t.Errorf("image after deletion: %d", st)
	}
	var l struct{ PendingCount int }
	agent.call("GET", "/api/agent/cashouts", nil, &l)
	if l.PendingCount != 0 {
		t.Errorf("cashout left behind: %+v", l)
	}
}
