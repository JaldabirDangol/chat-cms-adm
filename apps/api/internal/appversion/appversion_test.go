package appversion

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func quiet() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func TestVersions(t *testing.T) {
	for _, v := range []string{"0.0.0", "1.2.3", "10.0.9999"} {
		if !Valid(v) {
			t.Errorf("%q should be valid", v)
		}
	}
	for _, v := range []string{"", "1.2", "1.2.3.4", "01.2.3", "v1.2.3", "1.2.3-beta", "1.-2.3", "1.+2.3", "12345.0.0"} {
		if Valid(v) {
			t.Errorf("%q should be invalid", v)
		}
	}
	if Compare("1.10.0", "1.9.9") <= 0 || Compare("1.2.3", "1.2.3") != 0 || Compare("0.9.0", "1.0.0") >= 0 {
		t.Error("compare")
	}
	if Max("1.0.0", "1.2.0") != "1.2.0" || Max("1.3.0", "1.2.0") != "1.3.0" || Max("1.0.0", "") != "1.0.0" || Max("1.0.0", "x") != "1.0.0" {
		t.Error("max")
	}
}

// mino serves body for app-download and counts requests.
func mino(t *testing.T, status *atomic.Int32, body *atomic.Value) (*httptest.Server, *atomic.Int32) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Path != "/api/lqz/app-download" || r.Header.Get("Authorization") != "Bearer tok" {
			t.Errorf("unexpected request %s %q", r.URL.Path, r.Header.Get("Authorization"))
		}
		w.WriteHeader(int(status.Load()))
		_, _ = io.WriteString(w, body.Load().(string))
	}))
	t.Cleanup(srv.Close)
	return srv, &hits
}

func TestSource(t *testing.T) {
	var status atomic.Int32
	var body atomic.Value
	status.Store(200)
	body.Store(`{"data":{"customerApk":{"url":"https://cdn.example/app.apk","mime":"application/vnd.android.package-archive"},
		"customerVersion":"1.3.0","customerMinVersion":"1.2.0","teamVersion":"2.0.0","teamMinVersion":"2.1.0"}}`)
	srv, hits := mino(t, &status, &body)
	now := time.Unix(1000, 0)
	s := NewSource("1.0.0", "1.5.0", Mino{URL: srv.URL + "/", Site: "lqz", Token: "tok"}, quiet())
	s.now = func() time.Time { return now }
	ctx := context.Background()

	// Customer: Mino 1.2.0 beats the floor. Team: 2.1.0 is above the uploaded 2.0.0 → ignored.
	got := s.Get(ctx)
	want := Config{MinCustomer: "1.2.0", MinTeam: "1.5.0", CustomerDownload: "https://cdn.example/app.apk"}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}

	// Cached within the TTL.
	s.Get(ctx)
	if hits.Load() != 1 {
		t.Fatalf("hits %d, want 1", hits.Load())
	}

	// Mino fails after the TTL: last good values, and no retry on every request.
	status.Store(500)
	now = now.Add(2 * time.Minute)
	if got := s.Get(ctx); got != want {
		t.Fatalf("after failure got %+v", got)
	}
	s.Get(ctx)
	if hits.Load() != 2 {
		t.Fatalf("hits %d, want 2", hits.Load())
	}

	// Floor higher than Mino wins; a non-APK file gives no link; invalid minimum ignored.
	status.Store(200)
	body.Store(`{"data":{"customerApk":{"url":"https://cdn.example/x.zip","mime":"application/zip"},
		"customerVersion":"1.3.0","customerMinVersion":"0.9.0","teamVersion":"2.0.0","teamMinVersion":"two"}}`)
	now = now.Add(2 * time.Minute)
	if got := s.Get(ctx); got != (Config{MinCustomer: "1.0.0", MinTeam: "1.5.0"}) {
		t.Fatalf("floor: got %+v", got)
	}
}

func TestSourceWithoutMino(t *testing.T) {
	s := NewSource("1.1.0", "0.0.0", Mino{}, quiet())
	if got := s.Get(context.Background()); got != (Config{MinCustomer: "1.1.0", MinTeam: "0.0.0"}) {
		t.Fatalf("got %+v", got)
	}
}

func TestSourceMinoDownFromStart(t *testing.T) {
	s := NewSource("1.1.0", "0.0.0", Mino{URL: "http://127.0.0.1:1", Site: "lqz", Token: "tok"}, quiet())
	if got := s.Get(context.Background()); got != (Config{MinCustomer: "1.1.0", MinTeam: "0.0.0"}) {
		t.Fatalf("got %+v", got)
	}
}

func TestApkLink(t *testing.T) {
	for _, c := range []struct {
		m    *media
		want string
	}{
		{nil, ""},
		{&media{URL: "javascript:alert(1)", Mime: apkMime}, ""},
		{&media{URL: "/uploads/a.apk", Mime: apkMime}, ""},
		{&media{URL: "http://x.test/a.apk", Mime: apkMime}, "http://x.test/a.apk"},
	} {
		if got := apkLink(c.m); got != c.want {
			t.Errorf("%+v: got %q", c.m, got)
		}
	}
}
