package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"

	"lqz/api/internal/avatars"
	"lqz/api/internal/users"
)

// avatarUpload posts one picture to /api/me/avatar.
func (c *client) avatarUpload(data []byte) (int, users.User, string) {
	c.e.t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, _ := mw.CreateFormFile("file", "me.png")
	fw.Write(data)
	mw.Close()
	req, _ := http.NewRequest("POST", c.e.srv.URL+"/api/me/avatar", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", testOrigin)
	resp, err := c.hc.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out struct {
		User  users.User
		Error struct{ Code string }
	}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out.User, out.Error.Code
}

func (c *client) fetch(path string) (int, string, []byte) {
	c.e.t.Helper()
	resp, err := c.hc.Get(c.e.srv.URL + path)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header.Get("Cache-Control"), b
}

func TestAvatarUploadServeRemove(t *testing.T) {
	e := newEnv(t)
	cust := e.login("cust@example.com", "Cust")
	other := e.login("other@example.com", "Other")
	agent := e.login("agent@lqz.test", "Agent")

	// Google sign-in gives a picture first.
	g, err := e.app.Users.UpsertGoogle(context.Background(), users.GoogleProfile{
		Sub: "g-cust", Email: "cust@example.com", Name: "Cust", Picture: "https://lh3.example/a.png"})
	if err != nil || g.AvatarURL == nil || *g.AvatarURL != "https://lh3.example/a.png" || g.CustomAvatar {
		t.Fatalf("google: %v %+v", err, g)
	}

	st, u, _ := cust.avatarUpload(pngFile(t))
	if st != 200 || !u.CustomAvatar || u.AvatarURL == nil || !strings.HasPrefix(*u.AvatarURL, "/api/avatars/") {
		t.Fatalf("upload: %d %+v", st, u)
	}
	first := *u.AvatarURL
	var me struct{ User users.User }
	if cust.call("GET", "/api/me", nil, &me); me.User.AvatarURL == nil || *me.User.AvatarURL != first || !me.User.CustomAvatar {
		t.Fatalf("me: %+v", me.User)
	}

	// Owner and agents can load it; other customers and anonymous cannot.
	if st, cc, b := cust.fetch(first); st != 200 || !strings.Contains(cc, "immutable") || len(b) == 0 {
		t.Fatalf("owner fetch: %d %q", st, cc)
	}
	if st, _, _ := agent.fetch(first); st != 200 {
		t.Errorf("agent fetch: %d", st)
	}
	if st, _, _ := other.fetch(first); st != 404 {
		t.Errorf("other customer fetch: %d", st)
	}
	if st, _, _ := e.anon().fetch(first); st != 401 {
		t.Errorf("anon fetch: %d", st)
	}

	// Signing in with Google again keeps the upload.
	g, err = e.app.Users.UpsertGoogle(context.Background(), users.GoogleProfile{
		Sub: "g-cust", Email: "cust@example.com", Name: "Cust", Picture: "https://lh3.example/b.png"})
	if err != nil || g.AvatarURL == nil || *g.AvatarURL != first || !g.CustomAvatar {
		t.Fatalf("google again: %v %+v", err, g)
	}

	// Replacing gives a new URL and removes the old file.
	st, u, _ = cust.avatarUpload(pngFile(t))
	if st != 200 || u.AvatarURL == nil || *u.AvatarURL == first {
		t.Fatalf("replace: %d %+v", st, u)
	}
	if st, _, _ := cust.fetch(first); st != 404 {
		t.Errorf("old picture still served: %d", st)
	}

	// Remove → back to the latest Google picture.
	var out struct{ User users.User }
	if st := cust.call("POST", "/api/me/avatar/delete", nil, &out); st != 200 || out.User.CustomAvatar ||
		out.User.AvatarURL == nil || *out.User.AvatarURL != "https://lh3.example/b.png" {
		t.Fatalf("remove: %d %+v", st, out.User)
	}
	if st := cust.call("POST", "/api/me/avatar/delete", nil, &out); st != 200 {
		t.Errorf("remove twice: %d", st)
	}

	// Agents can change theirs too; dev-login users without Google fall back to none.
	st, au, _ := agent.avatarUpload(pngFile(t))
	if st != 200 || !au.CustomAvatar {
		t.Fatalf("agent upload: %d %+v", st, au)
	}
	if st := agent.call("POST", "/api/me/avatar/delete", nil, &out); st != 200 || out.User.AvatarURL != nil {
		t.Fatalf("agent remove: %d %+v", st, out.User)
	}
}

func TestAvatarRejects(t *testing.T) {
	e := newEnv(t)
	c := e.login("cust@example.com", "Cust")
	if st, _, code := c.avatarUpload([]byte("not an image at all")); st != 422 || code != "validation" {
		t.Errorf("not image: %d %s", st, code)
	}
	if st, _, _ := c.avatarUpload(bytes.Repeat([]byte{0}, avatars.MaxUploadBytes+10)); st != 413 {
		t.Errorf("too large: %d", st)
	}
	if st, _ := e.anon().errCode("POST", "/api/me/avatar/delete", nil); st != 401 {
		t.Errorf("anon remove: %d", st)
	}
	if st, _, _ := c.fetch("/api/avatars/not-a-uuid"); st != 404 {
		t.Errorf("bad id: %d", st)
	}
}
