// Package config reads the API configuration from environment variables.
// There is no dotenv loader: export variables in the shell (see README / Makefile).
package config

import (
	"errors"
	"fmt"
	"net/mail"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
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

	// SupportName is what customers see for every agent (header, reply labels, typing,
	// notifications). Agents' own names are never sent to customers.
	SupportName string

	// Oldest app versions still accepted (x.y.z), GET /api/app/config: a floor; the owner
	// sets the real minimum in Mino (internal/appversion).
	MobileMinVersionCustomer string
	MobileMinVersionTeam     string

	// Read-only Mino access for the app minimum versions; empty URL = env floor only.
	MinoURL, MinoSite, MinoToken string

	// FCMCredentialsFile is a Firebase service-account key; empty turns push off
	// (docs/api/push-v1.md).
	FCMCredentialsFile string

	// Outgoing email (docs/api/outreach-v1.md); off unless SMTP.Host and SMTP.From are set.
	SMTP SMTPConfig

	// Attachment storage (docs/api/attachments-v1.md): "disk" (default) or "spaces".
	Storage   string
	UploadDir string // disk
	Spaces    SpacesConfig
}

// SMTPConfig is the mail server used to email players.
type SMTPConfig struct {
	Host     string
	Port     int // 587 (STARTTLS) by default; 465 = TLS from the start
	Username string
	Password string
	From     string // sender address; the display name is SupportName
}

// MailEnabled reports whether email can be sent.
func (c *Config) MailEnabled() bool { return c.SMTP.Host != "" && c.SMTP.From != "" }

// SpacesConfig is a DigitalOcean Spaces (S3-compatible) bucket. The bucket must be private.
type SpacesConfig struct {
	Endpoint string // https://<region>.digitaloceanspaces.com
	Region   string // e.g. sgp1
	Bucket   string
	Key      string
	Secret   string
	Prefix   string // object key prefix, default "attachments/"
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
		SupportName:        orDefault(get("SUPPORT_NAME"), "Lucy Queen Zone"),
		Storage:            strings.ToLower(orDefault(get("STORAGE"), "disk")),
		FCMCredentialsFile: strings.TrimSpace(get("FCM_CREDENTIALS_FILE")),
		UploadDir:          orDefault(get("UPLOAD_DIR"), "./data/uploads"),
		Spaces: SpacesConfig{
			Endpoint: strings.TrimRight(strings.TrimSpace(get("SPACES_ENDPOINT")), "/"),
			Region:   strings.TrimSpace(get("SPACES_REGION")),
			Bucket:   strings.TrimSpace(get("SPACES_BUCKET")),
			Key:      strings.TrimSpace(get("SPACES_KEY")),
			Secret:   strings.TrimSpace(get("SPACES_SECRET")),
			Prefix:   orDefault(get("SPACES_PREFIX"), "attachments/"),
		},
	}
	if c.DatabaseURL == "" {
		return nil, errors.New("DATABASE_URL is required")
	}
	if err := parseSMTP(get, c); err != nil {
		return nil, err
	}
	c.MobileMinVersionCustomer = orDefault(get("MOBILE_MIN_VERSION_CUSTOMER"), "0.0.0")
	c.MobileMinVersionTeam = orDefault(get("MOBILE_MIN_VERSION_TEAM"), "0.0.0")
	for name, v := range map[string]string{"MOBILE_MIN_VERSION_CUSTOMER": c.MobileMinVersionCustomer,
		"MOBILE_MIN_VERSION_TEAM": c.MobileMinVersionTeam} {
		if !versionRe.MatchString(v) {
			return nil, fmt.Errorf("%s must be a version like 1.2.0, got %q", name, v)
		}
	}
	c.MinoURL = strings.TrimRight(strings.TrimSpace(get("MINO_URL")), "/")
	c.MinoSite = strings.TrimSpace(get("MINO_SITE"))
	c.MinoToken = strings.TrimSpace(get("MINO_TOKEN"))
	if c.MinoURL == "" || c.MinoSite == "" || c.MinoToken == "" {
		c.MinoURL = "" // all three or Mino is off (like web/admin without a token)
	} else if Origin(c.MinoURL) == "" {
		return nil, fmt.Errorf("MINO_URL %q must be an absolute http(s) URL", c.MinoURL)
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
	if n := utf8.RuneCountInString(c.SupportName); n > 60 || strings.ContainsFunc(c.SupportName, unicode.IsControl) {
		return nil, errors.New("SUPPORT_NAME must be at most 60 characters of plain text")
	}
	switch c.Storage {
	case "disk":
	case "spaces":
		sp := c.Spaces
		if sp.Endpoint == "" || sp.Region == "" || sp.Bucket == "" || sp.Key == "" || sp.Secret == "" {
			return nil, errors.New("STORAGE=spaces needs SPACES_ENDPOINT, SPACES_REGION, SPACES_BUCKET, SPACES_KEY and SPACES_SECRET")
		}
		if !strings.HasPrefix(sp.Endpoint, "https://") || Origin(sp.Endpoint) != sp.Endpoint {
			return nil, fmt.Errorf("SPACES_ENDPOINT %q must be an https origin such as https://sgp1.digitaloceanspaces.com", sp.Endpoint)
		}
	default:
		return nil, fmt.Errorf("STORAGE must be disk or spaces, got %q", c.Storage)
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

func parseSMTP(get func(string) string, c *Config) error {
	c.SMTP = SMTPConfig{
		Host:     strings.TrimSpace(get("SMTP_HOST")),
		Username: strings.TrimSpace(get("SMTP_USERNAME")),
		Password: get("SMTP_PASSWORD"),
		From:     strings.ToLower(strings.TrimSpace(get("MAIL_FROM"))),
		Port:     587,
	}
	if v := strings.TrimSpace(get("SMTP_PORT")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 65535 {
			return fmt.Errorf("SMTP_PORT must be a port number, got %q", v)
		}
		c.SMTP.Port = n
	}
	if (c.SMTP.Host == "") != (c.SMTP.From == "") {
		return errors.New("set both SMTP_HOST and MAIL_FROM to send email, or neither")
	}
	if (c.SMTP.Username == "") != (c.SMTP.Password == "") {
		return errors.New("set both SMTP_USERNAME and SMTP_PASSWORD, or neither")
	}
	if c.SMTP.From != "" {
		if addr, err := mail.ParseAddress(c.SMTP.From); err != nil || addr.Address != c.SMTP.From {
			return fmt.Errorf("MAIL_FROM %q must be a plain email address such as support@example.com", c.SMTP.From)
		}
	}
	if strings.ContainsAny(c.SMTP.Host, " /:") {
		return fmt.Errorf("SMTP_HOST %q must be a host name without a port", c.SMTP.Host)
	}
	return nil
}

// versionRe matches an app version x.y.z (no leading zeros beyond a single 0).
var versionRe = regexp.MustCompile(`^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$`)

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
