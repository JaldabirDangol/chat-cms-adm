// Package config reads the API configuration from environment variables.
// There is no dotenv loader: export variables in the shell (see README / Makefile).
package config

import (
	"errors"
	"fmt"
	"net/mail"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"
)

// Config is the runtime configuration. See docs/api/chat-v1.md ("Environment") and
// docs/api/agent-v1.md ("Configuration").
type Config struct {
	DatabaseURL        string
	Addr               string
	PublicURL          string // origin of the website, e.g. http://localhost:3000
	AdminURL           string // origin of the agent dashboard, e.g. http://127.0.0.1:3001
	GoogleClientID     string
	GoogleClientSecret string
	AgentEmails        []string // lowercased; includes AgentLoginEmail
	AgentLoginEmail    string   // lowercased; with AgentLoginPassword enables POST /api/auth/password
	AgentLoginPassword string
	DevLogin           bool
	SessionTTL         time.Duration
	LogFormat          string // text | json
	TrustProxy         bool   // take the client IP from X-Forwarded-For (behind one reverse proxy)
}

// PublicOrigin returns scheme://host of PublicURL.
func (c *Config) PublicOrigin() string { return Origin(c.PublicURL) }

// AdminOrigin returns scheme://host of AdminURL.
func (c *Config) AdminOrigin() string { return Origin(c.AdminURL) }

// AllowedOrigins are the browser origins accepted for state-changing requests and WebSocket
// upgrades: the website and the agent dashboard.
func (c *Config) AllowedOrigins() []string { return []string{c.PublicOrigin(), c.AdminOrigin()} }

// SecureCookies reports whether cookies should carry the Secure flag (either app on https).
func (c *Config) SecureCookies() bool {
	return strings.HasPrefix(c.PublicURL, "https://") || strings.HasPrefix(c.AdminURL, "https://")
}

// PasswordLoginEnabled reports whether the agent email + password sign-in is configured.
func (c *Config) PasswordLoginEnabled() bool {
	return c.AgentLoginEmail != "" && c.AgentLoginPassword != ""
}

// minProductionPassword is the shortest AGENT_LOGIN_PASSWORD accepted on https.
const minProductionPassword = 12

// GoogleEnabled reports whether Google sign-in is configured.
func (c *Config) GoogleEnabled() bool { return c.GoogleClientID != "" && c.GoogleClientSecret != "" }

// Load reads and validates the configuration.
func Load() (*Config, error) { return parse(os.Getenv) }

func parse(get func(string) string) (*Config, error) {
	c := &Config{
		DatabaseURL:        get("DATABASE_URL"),
		Addr:               orDefault(get("ADDR"), ":8080"),
		PublicURL:          strings.TrimRight(orDefault(get("PUBLIC_URL"), "http://localhost:3000"), "/"),
		AdminURL:           strings.TrimRight(orDefault(get("ADMIN_URL"), "http://127.0.0.1:3001"), "/"),
		GoogleClientID:     strings.TrimSpace(get("GOOGLE_CLIENT_ID")),
		GoogleClientSecret: strings.TrimSpace(get("GOOGLE_CLIENT_SECRET")),
		AgentEmails:        ParseEmailList(get("AGENT_EMAILS")),
		AgentLoginEmail:    strings.ToLower(strings.TrimSpace(get("AGENT_LOGIN_EMAIL"))),
		AgentLoginPassword: get("AGENT_LOGIN_PASSWORD"),
		LogFormat:          orDefault(get("LOG_FORMAT"), "text"),
	}
	if c.DatabaseURL == "" {
		return nil, errors.New("DATABASE_URL is required")
	}
	if Origin(c.PublicURL) == "" {
		return nil, fmt.Errorf("PUBLIC_URL %q must be an absolute http(s) URL", c.PublicURL)
	}
	if Origin(c.AdminURL) == "" {
		return nil, fmt.Errorf("ADMIN_URL %q must be an absolute http(s) URL", c.AdminURL)
	}
	var err error
	if c.DevLogin, err = parseBool(get, "DEV_LOGIN"); err != nil {
		return nil, err
	}
	if c.TrustProxy, err = parseBool(get, "TRUST_PROXY"); err != nil {
		return nil, err
	}
	if c.DevLogin && c.SecureCookies() {
		return nil, errors.New("DEV_LOGIN=true is refused when PUBLIC_URL or ADMIN_URL is https (production)")
	}
	ttl, err := time.ParseDuration(orDefault(get("SESSION_TTL"), "720h"))
	if err != nil || ttl < time.Minute {
		return nil, fmt.Errorf("SESSION_TTL: invalid duration %q", get("SESSION_TTL"))
	}
	c.SessionTTL = ttl
	if c.LogFormat != "text" && c.LogFormat != "json" {
		return nil, fmt.Errorf("LOG_FORMAT must be text or json, got %q", c.LogFormat)
	}
	if (c.GoogleClientID == "") != (c.GoogleClientSecret == "") {
		return nil, errors.New("set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither")
	}
	if (c.AgentLoginEmail == "") != (c.AgentLoginPassword == "") {
		return nil, errors.New("set both AGENT_LOGIN_EMAIL and AGENT_LOGIN_PASSWORD, or neither")
	}
	if c.PasswordLoginEnabled() {
		if addr, err := mail.ParseAddress(c.AgentLoginEmail); err != nil || addr.Address != c.AgentLoginEmail {
			return nil, fmt.Errorf("AGENT_LOGIN_EMAIL %q is not an email address", c.AgentLoginEmail)
		}
		if len(c.AgentLoginPassword) > 200 {
			return nil, errors.New("AGENT_LOGIN_PASSWORD must be at most 200 characters")
		}
		if c.SecureCookies() && len(c.AgentLoginPassword) < minProductionPassword {
			return nil, fmt.Errorf("AGENT_LOGIN_PASSWORD must be at least %d characters when PUBLIC_URL or ADMIN_URL is https", minProductionPassword)
		}
		if !slices.Contains(c.AgentEmails, c.AgentLoginEmail) {
			c.AgentEmails = append(c.AgentEmails, c.AgentLoginEmail)
		}
	}
	return c, nil
}

// ParseEmailList splits a comma-separated list into trimmed, lowercased, non-empty emails.
func ParseEmailList(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.ToLower(strings.TrimSpace(p)); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// Origin returns scheme://host of an http(s) URL, or "" if it is not one.
func Origin(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return u.Scheme + "://" + u.Host
}

func parseBool(get func(string) string, key string) (bool, error) {
	switch v := strings.ToLower(strings.TrimSpace(get(key))); v {
	case "", "false", "0", "no":
		return false, nil
	case "true", "1", "yes":
		return true, nil
	default:
		return false, fmt.Errorf("%s: invalid boolean %q", key, v)
	}
}

func orDefault(v, def string) string {
	if v = strings.TrimSpace(v); v == "" {
		return def
	}
	return v
}
