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
		"bad mino url":             {"DATABASE_URL": "x", "MINO_URL": "mino:1337", "MINO_SITE": "lqz", "MINO_TOKEN": "t"},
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
		"bad storage":              {"DATABASE_URL": "x", "STORAGE": "s3"},
		"spaces without bucket":    {"DATABASE_URL": "x", "STORAGE": "spaces", "SPACES_ENDPOINT": "https://sgp1.digitaloceanspaces.com", "SPACES_REGION": "sgp1", "SPACES_KEY": "k", "SPACES_SECRET": "s"},
		"spaces on http":           {"DATABASE_URL": "x", "STORAGE": "spaces", "SPACES_ENDPOINT": "http://sgp1.digitaloceanspaces.com", "SPACES_REGION": "sgp1", "SPACES_BUCKET": "b", "SPACES_KEY": "k", "SPACES_SECRET": "s"},
		"huge agent password":      {"DATABASE_URL": "x", "AGENT_LOGIN_EMAIL": "a@x.com", "AGENT_LOGIN_PASSWORD": strings.Repeat("p", 201)},
		"smtp without from":        {"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com"},
		"from without smtp":        {"DATABASE_URL": "x", "MAIL_FROM": "support@example.com"},
		"bad mail from":            {"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com", "MAIL_FROM": "Support <support@example.com>"},
		"bad smtp port":            {"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com", "MAIL_FROM": "s@example.com", "SMTP_PORT": "99999"},
		"smtp host with port":      {"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com:587", "MAIL_FROM": "s@example.com"},
		"smtp user only":           {"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com", "MAIL_FROM": "s@example.com", "SMTP_USERNAME": "u"},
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

func TestParseStorage(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x"}))
	if err != nil || c.Storage != "disk" || c.UploadDir != "./data/uploads" {
		t.Fatalf("defaults: %+v %v", c, err)
	}
	c, err = parse(env(map[string]string{"DATABASE_URL": "x", "STORAGE": "Spaces",
		"SPACES_ENDPOINT": "https://sgp1.digitaloceanspaces.com/", "SPACES_REGION": "sgp1",
		"SPACES_BUCKET": "lqz", "SPACES_KEY": "k", "SPACES_SECRET": "s"}))
	if err != nil || c.Storage != "spaces" || c.Spaces.Endpoint != "https://sgp1.digitaloceanspaces.com" || c.Spaces.Prefix != "attachments/" {
		t.Fatalf("spaces: %+v %v", c, err)
	}
}

func TestParseSupportName(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x"}))
	if err != nil || c.SupportName != "Lucy Queen Zone" {
		t.Fatalf("default: %q %v", c.SupportName, err)
	}
	c, _ = parse(env(map[string]string{"DATABASE_URL": "x", "SUPPORT_NAME": "  LQZ Team "}))
	if c.SupportName != "LQZ Team" {
		t.Fatalf("trimmed: %q", c.SupportName)
	}
	for _, bad := range []string{strings.Repeat("x", 61), "a\nb"} {
		if _, err := parse(env(map[string]string{"DATABASE_URL": "x", "SUPPORT_NAME": bad})); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestParseSMTP(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x"}))
	if err != nil || c.MailEnabled() {
		t.Fatalf("mail should be off by default: %v %+v", err, c.SMTP)
	}
	c, err = parse(env(map[string]string{"DATABASE_URL": "x", "SMTP_HOST": "smtp.example.com",
		"MAIL_FROM": " Support@Example.com ", "SMTP_USERNAME": "u", "SMTP_PASSWORD": "p", "SMTP_PORT": "465"}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.MailEnabled() || c.SMTP.From != "support@example.com" || c.SMTP.Port != 465 {
		t.Fatalf("unexpected smtp: %+v", c.SMTP)
	}
}

func TestParseMino(t *testing.T) {
	c, err := parse(env(map[string]string{"DATABASE_URL": "x", "MINO_URL": " http://mino:1337/ ", "MINO_SITE": "lqz", "MINO_TOKEN": "t"}))
	if err != nil || c.MinoURL != "http://mino:1337" || c.MinoSite != "lqz" || c.MinoToken != "t" {
		t.Fatalf("%+v %v", c, err)
	}
	c, err = parse(env(map[string]string{"DATABASE_URL": "x", "MINO_URL": "http://mino:1337", "MINO_SITE": "lqz"}))
	if err != nil || c.MinoURL != "" {
		t.Fatalf("no token should turn Mino off: %+v %v", c, err)
	}
}
