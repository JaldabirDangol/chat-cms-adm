package httpx

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecode(t *testing.T) {
	type body struct {
		A string `json:"a"`
	}
	cases := []struct {
		name, ctype, body string
		status            int // 0 = ok
	}{
		{"ok", "application/json", `{"a":"x"}`, 0},
		{"ok charset", "application/json; charset=utf-8", `{"a":"x"}`, 0},
		{"wrong type", "text/plain", `{"a":"x"}`, 400},
		{"unknown field", "application/json", `{"a":"x","b":1}`, 400},
		{"malformed", "application/json", `{"a":`, 400},
		{"empty", "application/json", ``, 400},
		{"trailing", "application/json", `{"a":"x"}{}`, 400},
		{"too large", "application/json", `{"a":"` + strings.Repeat("x", MaxBodyBytes) + `"}`, 413},
	}
	for _, c := range cases {
		r := httptest.NewRequest("POST", "/", strings.NewReader(c.body))
		r.Header.Set("Content-Type", c.ctype)
		var b body
		err := Decode(httptest.NewRecorder(), r, &b)
		if c.status == 0 {
			if err != nil || b.A != "x" {
				t.Errorf("%s: err=%v b=%+v", c.name, err, b)
			}
			continue
		}
		var e *Error
		if !errors.As(err, &e) || e.Status != c.status {
			t.Errorf("%s: want status %d, got %v", c.name, c.status, err)
		}
	}
}

func TestIsUUID(t *testing.T) {
	for s, want := range map[string]bool{
		"0b6f1c8e-3a2d-4c5b-9e7f-1a2b3c4d5e6f": true,
		"0B6F1C8E-3A2D-4C5B-9E7F-1A2B3C4D5E6F": true,
		"0b6f1c8e3a2d4c5b9e7f1a2b3c4d5e6f":     false,
		"0b6f1c8e-3a2d-4c5b-9e7f-1a2b3c4d5e6g": false,
		"":                                     false,
		"not-a-uuid":                           false,
	} {
		if IsUUID(s) != want {
			t.Errorf("IsUUID(%q) != %v", s, want)
		}
	}
}

func TestWriteErrorHidesInternal(t *testing.T) {
	rec := httptest.NewRecorder()
	var logged error
	WriteError(rec, httptest.NewRequest("GET", "/", nil), errors.New("secret db detail"), func(_ *http.Request, err error) { logged = err })
	if rec.Code != 500 || strings.Contains(rec.Body.String(), "secret") || logged == nil {
		t.Fatalf("got %d %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"code":"internal"`) {
		t.Fatal(rec.Body.String())
	}
}
