package push

import (
	"lqz/api/internal/db/sqlc"

	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func keyFile(t *testing.T, change func(map[string]string)) []byte {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]string{"type": "service_account", "project_id": "lqz-test", "private_key_id": "kid1",
		"private_key":  string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"client_email": "push@lqz-test.iam.gserviceaccount.com", "token_uri": "https://oauth2.example/token"}
	if change != nil {
		change(m)
	}
	b, _ := json.Marshal(m)
	return b
}

func TestFCMKeyFile(t *testing.T) {
	if s, err := LoadFCM(""); s != nil || err != nil {
		t.Fatalf("empty path: %v %v", s, err)
	}
	if _, err := LoadFCM("/does/not/exist.json"); err == nil {
		t.Fatal("missing file accepted")
	}
	for name, data := range map[string][]byte{
		"not json":       []byte("nope"),
		"app config":     []byte(`{"project_info":{}}`),
		"bad project":    keyFile(t, func(m map[string]string) { m["project_id"] = "../x" }),
		"http token uri": keyFile(t, func(m map[string]string) { m["token_uri"] = "http://x" }),
		"bad key":        keyFile(t, func(m map[string]string) { m["private_key"] = "SECRETKEY" }),
	} {
		_, err := newFCM(data)
		if err == nil {
			t.Errorf("%s: accepted", name)
		} else if strings.Contains(err.Error(), "SECRETKEY") {
			t.Errorf("%s: error leaks the key", name)
		}
	}
}

func TestFCMSend(t *testing.T) {
	f, err := newFCM(keyFile(t, nil))
	if err != nil {
		t.Fatal(err)
	}
	var (
		signIns int
		status  = 200
		reply   = `{"name":"projects/lqz-test/messages/1"}`
		got     struct {
			Message struct {
				Token        string
				Data         map[string]string
				Notification any
				Android      map[string]string
			}
		}
	)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		signIns++
		parts := strings.Split(r.FormValue("assertion"), ".")
		if len(parts) != 3 {
			t.Errorf("assertion: %v", parts)
			return
		}
		sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
		sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
		if err := rsa.VerifyPKCS1v15(&f.key.PublicKey, crypto.SHA256, sum[:], sig); err != nil {
			t.Errorf("signature: %v", err)
		}
		claims, _ := base64.RawURLEncoding.DecodeString(parts[1])
		if !strings.Contains(string(claims), fcmScope) {
			t.Errorf("claims: %s", claims)
		}
		_, _ = w.Write([]byte(`{"access_token":"at","expires_in":3600}`))
	})
	mux.HandleFunc("POST /v1/projects/lqz-test/messages:send", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer at" {
			t.Errorf("authorization: %q", r.Header.Get("Authorization"))
		}
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil {
			t.Error(err)
		}
		w.Header().Set("Retry-After", "30")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(reply))
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	f.baseURL, f.tokenURL = srv.URL, srv.URL+"/token"

	ctx := context.Background()
	n := Notification{Token: "phone", Title: "Ana", Body: "hi", ConversationID: "c1", Sound: true, Badge: 3}
	for range 2 {
		if err := f.Send(ctx, n); err != nil {
			t.Fatal(err)
		}
	}
	if signIns != 1 {
		t.Errorf("access token not reused: %d sign-ins", signIns)
	}
	d := got.Message.Data
	if got.Message.Token != "phone" || got.Message.Notification != nil || got.Message.Android["priority"] != "HIGH" ||
		d["title"] != "Ana" || d["message"] != "hi" || d["tag"] != "c1" || d["channelId"] != "messages" ||
		d["sound"] != "message_chime.wav" || d["body"] != `{"conversationId":"c1"}` || d["badge"] != "3" {
		t.Errorf("message: %+v", got.Message)
	}
	n.Sound = false
	got.Message.Data = nil
	if err := f.Send(ctx, n); err != nil || got.Message.Data["channelId"] != "messages-silent" {
		t.Errorf("silent: %v %+v", err, got.Message.Data)
	}

	fails := func(s int, body string) error {
		status, reply = s, body
		return f.Send(ctx, n)
	}
	if err := fails(404, `{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`); !errors.Is(err, ErrUnregistered) {
		t.Errorf("unregistered: %v", err)
	}
	var temp *TemporaryError
	if err := fails(503, `{}`); !errors.As(err, &temp) || temp.After != 30*time.Second {
		t.Errorf("503: %v", err)
	}
	if err := fails(400, `{"error":{"status":"INVALID_ARGUMENT"}}`); err == nil || errors.As(err, &temp) || errors.Is(err, ErrUnregistered) {
		t.Errorf("400 must be permanent and keep the device: %v", err)
	}
	// A rejected access token is replaced on the next try.
	if err := fails(401, `{}`); !errors.As(err, &temp) {
		t.Errorf("401: %v", err)
	}
	if err := fails(200, `{}`); err != nil || signIns != 2 {
		t.Errorf("after 401: %v, %d sign-ins", err, signIns)
	}
}

func TestPreview(t *testing.T) {
	long := preview(strings.Repeat("é", 200), 0, 0)
	if r := []rune(long); len(r) != 120 || r[119] != '…' {
		t.Errorf("long: %d %q", len(r), long)
	}
	for _, c := range []struct {
		body          string
		files, images int
		want          string
	}{
		{" a\n\n b ", 1, 1, "a b"}, {"", 1, 1, "Sent a photo"}, {"", 3, 3, "Sent 3 photos"},
		{"", 1, 0, "Sent a file"}, {"", 2, 1, "Sent 2 files"}, {"", 0, 0, "New message"},
	} {
		if got := preview(c.body, c.files, c.images); got != c.want {
			t.Errorf("preview(%q, %d, %d) = %q", c.body, c.files, c.images, got)
		}
	}
}

func TestBackoff(t *testing.T) {
	if backoff(1) != 5*time.Second || backoff(2) != 20*time.Second || backoff(20) != maxBackoff {
		t.Errorf("backoff: %v %v %v", backoff(1), backoff(2), backoff(20))
	}
}

func TestSummary(t *testing.T) {
	row := func(body string, files, images, total int32) sqlc.ListPushUnreadRow {
		return sqlc.ListPushUnreadRow{Body: body, Files: files, Images: images, Total: total}
	}
	// One unread: the name and the message, as before.
	if title, body := summary("Ana", []sqlc.ListPushUnreadRow{row("hi", 0, 0, 1)}); title != "Ana" || body != "hi" {
		t.Errorf("one: %q %q", title, body)
	}
	// Several: oldest first, the count in the title. Rows come newest first.
	title, body := summary("Ana", []sqlc.ListPushUnreadRow{row("third", 0, 0, 3), row("", 1, 1, 3), row("first", 0, 0, 3)})
	if title != "Ana · 3 new messages" || body != "first\nSent a photo\nthird" {
		t.Errorf("three: %q %q", title, body)
	}
	// More than fit: a line for the rest.
	rows := []sqlc.ListPushUnreadRow{row("9", 0, 0, 9), row("8", 0, 0, 9)}
	if title, body := summary("Ana", rows); title != "Ana · 9 new messages" || body != "+7 earlier messages\n8\n9" {
		t.Errorf("nine: %q %q", title, body)
	}
}
