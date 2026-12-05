package server

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"
	"time"

	"lqz/api/internal/chat"
	"lqz/api/internal/storage"
)

func testStore(t *testing.T) storage.Store {
	t.Helper()
	d, err := storage.NewDisk(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func pngFile(t *testing.T) []byte {
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 5, 2))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// upload posts one file and returns the status, the attachment and the error code.
func (c *client) upload(name string, data []byte) (int, chat.Attachment, string) {
	c.e.t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, _ := mw.CreateFormFile("file", name)
	fw.Write(data)
	mw.Close()
	req, _ := http.NewRequest("POST", c.e.srv.URL+"/api/attachments", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", testOrigin)
	resp, err := c.hc.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out struct {
		Attachment chat.Attachment
		Error      struct{ Code string }
	}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out.Attachment, out.Error.Code
}

func (c *client) sendWith(path, body string, ids ...string) (int, chat.Message, string) {
	c.e.t.Helper()
	var out struct {
		Message chat.Message
		Error   struct{ Code string }
	}
	st := c.call("POST", path, map[string]any{"body": body, "clientId": newClientID(), "attachmentIds": ids}, &out)
	return st, out.Message, out.Error.Code
}

func TestAttachmentUploadSendDownload(t *testing.T) {
	e := newEnv(t)
	cust := e.login("ann@example.com", "Ann")
	other := e.login("bob@example.com", "Bob")
	agent := e.login("agent@lqz.test", "Agent")

	st, att, _ := cust.upload("../../receipt.png", pngFile(t))
	if st != 201 || att.Kind != "image" || att.ContentType != "image/png" || att.Name != "receipt.png" ||
		*att.Width != 5 || *att.Height != 2 || att.URL != "/api/attachments/"+att.ID {
		t.Fatalf("upload: %d %+v", st, att)
	}

	// Before sending: only the uploader can read it.
	if resp, _ := cust.request("GET", att.URL, nil, nil); resp.StatusCode != 200 {
		t.Fatalf("uploader GET: %d", resp.StatusCode)
	}
	for name, c := range map[string]*client{"other customer": other, "agent": agent, "anonymous": e.anon()} {
		resp, _ := c.request("GET", att.URL, nil, nil)
		if want := map[bool]int{true: 401, false: 404}[c.user.ID == ""]; resp.StatusCode != want {
			t.Errorf("%s GET unsent: %d, want %d", name, resp.StatusCode, want)
		}
	}

	// Someone else cannot send my upload.
	if st, _, code := other.sendWith(customerMsgs, "", att.ID); st != 422 || code != "validation" {
		t.Fatalf("other sends my upload: %d %s", st, code)
	}

	// Image only, empty body.
	st, msg, _ := cust.sendWith(customerMsgs, "  ", att.ID)
	if st != 201 || msg.Body != "" || len(msg.Attachments) != 1 || msg.Attachments[0].ID != att.ID {
		t.Fatalf("send: %d %+v", st, msg)
	}
	// Already sent → cannot be reused.
	if st, _, _ := cust.sendWith(customerMsgs, "again", att.ID); st != 422 {
		t.Fatalf("reuse: %d", st)
	}
	// Empty body without attachments still rejected.
	if st, _, _ := cust.sendWith(customerMsgs, " "); st != 422 {
		t.Fatalf("empty: %d", st)
	}

	// After sending: customer of the conversation and agents; nobody else.
	resp, data := agent.request("GET", att.URL, nil, nil)
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "image/png" ||
		!strings.HasPrefix(resp.Header.Get("Content-Disposition"), "inline") ||
		resp.Header.Get("X-Content-Type-Options") != "nosniff" ||
		!strings.Contains(resp.Header.Get("Content-Security-Policy"), "sandbox") {
		t.Fatalf("agent GET: %d %v", resp.StatusCode, resp.Header)
	}
	if _, err := png.Decode(bytes.NewReader(data)); err != nil {
		t.Fatalf("download is not the png: %v", err)
	}
	if resp, _ := other.request("GET", att.URL, nil, nil); resp.StatusCode != 404 {
		t.Fatalf("other customer after send: %d", resp.StatusCode)
	}
	for _, bad := range []string{"/api/attachments/nope", "/api/attachments/00000000-0000-4000-8000-000000000000"} {
		if resp, _ := cust.request("GET", bad, nil, nil); resp.StatusCode != 404 {
			t.Errorf("%s: %d", bad, resp.StatusCode)
		}
	}

	// Lists and the conversation preview carry attachments; text messages have [].
	cust.send(customerMsgs, "text")
	p := cust.page(customerMsgs)
	if len(p.Messages) != 2 || len(p.Messages[0].Attachments) != 1 || p.Messages[1].Attachments == nil {
		t.Fatalf("page: %+v", p.Messages)
	}
	_, raw := cust.request("GET", customerMsgs, nil, nil)
	if !bytes.Contains(raw, []byte(`"attachments":[]`)) {
		t.Fatalf("text message attachments not []: %s", raw)
	}
	conv := cust.conversation()
	agent.send(agentMsgs(conv.ID), "reply")
	st2, fileAtt, _ := agent.upload("notes.txt", []byte("order 42\n"))
	if st2 != 201 || fileAtt.Kind != "file" {
		t.Fatalf("agent upload: %d %+v", st2, fileAtt)
	}
	if st, m, _ := agent.sendWith(agentMsgs(conv.ID), "see file", fileAtt.ID); st != 201 || len(m.Attachments) != 1 {
		t.Fatalf("agent send: %d", st)
	}
	if c := agent.agentConv(conv.ID); c.LastMessage == nil || len(c.LastMessage.Attachments) != 1 {
		t.Fatalf("preview attachments: %+v", c.LastMessage)
	}
	resp, _ = cust.request("GET", fileAtt.URL, nil, nil)
	if resp.StatusCode != 200 || !strings.HasPrefix(resp.Header.Get("Content-Disposition"), "attachment") {
		t.Fatalf("customer gets agent file: %d %s", resp.StatusCode, resp.Header.Get("Content-Disposition"))
	}
}

func TestAttachmentIdempotentSend(t *testing.T) {
	e := newEnv(t)
	cust := e.login("ann@example.com", "Ann")
	_, att, _ := cust.upload("a.png", pngFile(t))
	body := map[string]any{"body": "pic", "clientId": newClientID(), "attachmentIds": []string{att.ID}}
	var first, second struct{ Message chat.Message }
	if st := cust.call("POST", customerMsgs, body, &first); st != 201 {
		t.Fatalf("first: %d", st)
	}
	if st := cust.call("POST", customerMsgs, body, &second); st != 200 {
		t.Fatalf("retry: %d", st)
	}
	if second.Message.ID != first.Message.ID || len(second.Message.Attachments) != 1 {
		t.Fatalf("retry returned %+v", second.Message)
	}
}

func TestAttachmentValidation(t *testing.T) {
	e := newEnv(t)
	cust := e.login("ann@example.com", "Ann")
	for name, data := range map[string][]byte{
		"svg":     []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`),
		"html":    []byte("<html><script>alert(1)</script></html>"),
		"spoofed": append([]byte("\x89PNG\r\n\x1a\n"), "not really a png"...),
		"empty":   nil,
	} {
		if st, _, code := cust.upload(name+".png", data); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	big := make([]byte, chat.MaxUploadBytes+1)
	copy(big, "%PDF-1.7")
	if st, _, _ := cust.upload("big.pdf", big); st != 413 {
		t.Errorf("oversize: %d", st)
	}
	// Wrong form field / not multipart.
	if resp, _ := cust.request("POST", "/api/attachments", map[string]string{"x": "y"}, nil); resp.StatusCode != 422 {
		t.Errorf("json body: %d", resp.StatusCode)
	}
	// Cross-origin upload refused.
	req, _ := http.NewRequest("POST", e.srv.URL+"/api/attachments", strings.NewReader(""))
	req.Header.Set("Origin", "https://evil.example")
	resp, err := cust.hc.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 403 {
		t.Errorf("cross-origin: %d", resp.StatusCode)
	}
	if st, _, _ := e.anon().upload("a.png", pngFile(t)); st != 401 {
		t.Errorf("anonymous upload: %d", st)
	}
}

func TestSweepStaleUploads(t *testing.T) {
	e := newEnv(t)
	cust := e.login("ann@example.com", "Ann")
	_, stale, _ := cust.upload("old.png", pngFile(t))
	_, sent, _ := cust.upload("sent.png", pngFile(t))
	cust.sendWith(customerMsgs, "", sent.ID)
	_, fresh, _ := cust.upload("new.png", pngFile(t))
	if _, err := e.app.Pool.Exec(t.Context(), `UPDATE attachments SET created_at = now() - interval '2 days' WHERE id = ANY($1)`,
		[]string{stale.ID, sent.ID}); err != nil {
		t.Fatal(err)
	}
	n, err := e.app.Chat.SweepStaleUploads(t.Context(), time.Now())
	if err != nil || n != 1 {
		t.Fatalf("swept %d %v", n, err)
	}
	if resp, _ := cust.request("GET", stale.URL, nil, nil); resp.StatusCode != 404 {
		t.Errorf("stale still served: %d", resp.StatusCode)
	}
	for _, a := range []chat.Attachment{sent, fresh} {
		if resp, _ := cust.request("GET", a.URL, nil, nil); resp.StatusCode != 200 {
			t.Errorf("%s removed: %d", a.Name, resp.StatusCode)
		}
	}
}
