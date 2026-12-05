package config

import (
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestParseDefaults(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "postgres://x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.Addr != ":8080" || c.PublicURL != "http://localhost:3000" || c.AdminURL != "http://127.0.0.1:3001" || c.SessionTTL != 720*time.Hour || c.DevLogin || c.GoogleEnabled() {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestParseErrors(t *testing.T) {
	cases := map[string]map[string]string{
		"missing db":               {},
		"dev login on https":       {"DATABASE_URL": "x", "PUBLIC_URL": "https://lqz.example", "DEV_LOGIN": "true"},
		"dev login on https admin": {"DATABASE_URL": "x", "ADMIN_URL": "https://admin.lqz.example", "DEV_LOGIN": "true"},
		"bad admin url":            {"DATABASE_URL": "x", "ADMIN_URL": "admin"},
		"bad bool":                 {"DATABASE_URL": "x", "DEV_LOGIN": "maybe"},
		"bad ttl":                  {"DATABASE_URL": "x", "SESSION_TTL": "forever"},
		"half google":              {"DATABASE_URL": "x", "GOOGLE_CLIENT_ID": "id"},
		"bad public url":           {"DATABASE_URL": "x", "PUBLIC_URL": "localhost:3000"},
		"bad log format":           {"DATABASE_URL": "x", "LOG_FORMAT": "xml"},
		"half agent login":         {"DATABASE_URL": "x", "AGENT_LOGIN_EMAIL": "a@x.com"},
		"agent password only":      {"DATABASE_URL": "x", "AGENT_LOGIN_PASSWORD": "secret"},
		"bad agent login email":    {"DATABASE_URL": "x", "AGENT_LOGIN_EMAIL": "not an email", "AGENT_LOGIN_PASSWORD": "secret"},
		"short password on https":  {"DATABASE_URL": "x", "PUBLIC_URL": "https://lqz.example", "AGENT_LOGIN_EMAIL": "a@x.com", "AGENT_LOGIN_PASSWORD": "short"},
		"huge agent password":      {"DATABASE_URL": "x", "AGENT_LOGIN_EMAIL": "a@x.com", "AGENT_LOGIN_PASSWORD": strings.Repeat("p", 201)},
	}
	for name, m := range cases {
		if _, err := parse(env(m)); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}

func TestAgentLogin(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x", "AGENT_EMAILS": "b@x.com",
		"AGENT_LOGIN_EMAIL": " A@X.com ", "AGENT_LOGIN_PASSWORD": "pw"}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.PasswordLoginEnabled() || c.AgentLoginEmail != "a@x.com" || c.AgentLoginPassword != "pw" {
		t.Fatalf("agent login: %+v", c)
	}
	if got := strings.Join(c.AgentEmails, "|"); got != "b@x.com|a@x.com" {
		t.Fatalf("login email must be an agent: %q", got)
	}
	// Already listed: not duplicated. Long enough password is accepted on https.
	c, err = parse(env(map[string]string{"DATABASE_URL": "x", "PUBLIC_URL": "https://lqz.example",
		"AGENT_EMAILS": "a@x.com", "AGENT_LOGIN_EMAIL": "a@x.com", "AGENT_LOGIN_PASSWORD": "twelve-chars"}))
	if err != nil {
		t.Fatal(err)
	}
	if len(c.AgentEmails) != 1 {
		t.Fatalf("duplicated: %v", c.AgentEmails)
	}
	c, _ = parse(env(map[string]string{"DATABASE_URL": "x"}))
	if c.PasswordLoginEnabled() {
		t.Fatal("password login must be off by default")
	}
}

func TestParseEmailList(t *testing.T) {
	got := strings.Join(ParseEmailList(" A@x.com, ,b@Y.com "), "|")
	if got != "a@x.com|b@y.com" {
		t.Fatalf("got %q", got)
	}
}

func TestOriginsAndSecureCookies(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x", "PUBLIC_URL": "https://lqz.example/", "ADMIN_URL": "https://admin.lqz.example/"}))
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(c.AllowedOrigins(), " "); got != "https://lqz.example https://admin.lqz.example" {
		t.Fatalf("origins %q", got)
	}
	if !c.SecureCookies() {
		t.Fatal("https apps must use Secure cookies")
	}
	c, _ = parse(env(map[string]string{"DATABASE_URL": "x", "ADMIN_URL": "https://admin.lqz.example"}))
	if !c.SecureCookies() {
		t.Fatal("https admin alone must use Secure cookies")
	}
	c, _ = parse(env(map[string]string{"DATABASE_URL": "x"}))
	if c.SecureCookies() {
		t.Fatal("http dev must not use Secure cookies")
	}
}
