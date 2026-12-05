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
	if c.Addr != ":8080" || c.PublicURL != "http://localhost:3000" || c.SessionTTL != 720*time.Hour || c.DevLogin || c.GoogleEnabled() {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestParseErrors(t *testing.T) {
	cases := map[string]map[string]string{
		"missing db":         {},
		"dev login on https": {"DATABASE_URL": "x", "PUBLIC_URL": "https://lqz.example", "DEV_LOGIN": "true"},
		"bad bool":           {"DATABASE_URL": "x", "DEV_LOGIN": "maybe"},
		"bad ttl":            {"DATABASE_URL": "x", "SESSION_TTL": "forever"},
		"half google":        {"DATABASE_URL": "x", "GOOGLE_CLIENT_ID": "id"},
		"bad public url":     {"DATABASE_URL": "x", "PUBLIC_URL": "localhost:3000"},
		"bad log format":     {"DATABASE_URL": "x", "LOG_FORMAT": "xml"},
	}
	for name, m := range cases {
		if _, err := parse(env(m)); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}

func TestParseEmailList(t *testing.T) {
	got := strings.Join(ParseEmailList(" A@x.com, ,b@Y.com "), "|")
	if got != "a@x.com|b@y.com" {
		t.Fatalf("got %q", got)
	}
}
