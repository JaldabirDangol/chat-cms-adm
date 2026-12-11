package push

import (
	"bytes"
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
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	fcmScope = "https://www.googleapis.com/auth/firebase.messaging"
	fcmURL   = "https://fcm.googleapis.com"
	fcmTTL   = "86400s" // a phone that is off gets it within a day

	// Must match packages/mobile-kit/src/alerts (channels, sound file, vibration, accent).
	channelSound  = "messages"
	channelSilent = "messages-silent"
	soundFile     = "message_chime.wav"
	vibration     = "[0,180,90,180]"
	accent        = "#f5c23a"
)

var projectRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{2,62}$`)

// FCM sends through Firebase Cloud Messaging's HTTP v1 API with a service-account key. The
// two calls it needs are small enough not to pull in Google's SDK.
type FCM struct {
	project  string
	email    string
	keyID    string
	tokenURL string
	baseURL  string
	key      *rsa.PrivateKey
	hc       *http.Client

	mu      sync.Mutex
	access  string
	expires time.Time
}

// LoadFCM reads a Firebase service-account key file. An empty path returns nil: push is off.
func LoadFCM(path string) (Sender, error) {
	if path == "" {
		return nil, nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("FCM_CREDENTIALS_FILE: %w", err)
	}
	f, err := newFCM(data)
	if err != nil {
		return nil, fmt.Errorf("FCM_CREDENTIALS_FILE %s: %w", path, err)
	}
	return f, nil
}

func newFCM(data []byte) (*FCM, error) {
	var in struct {
		Type       string `json:"type"`
		ProjectID  string `json:"project_id"`
		KeyID      string `json:"private_key_id"`
		PrivateKey string `json:"private_key"`
		Email      string `json:"client_email"`
		TokenURI   string `json:"token_uri"`
	}
	// Errors never include the file's content: it holds a private key.
	if json.Unmarshal(data, &in) != nil {
		return nil, errors.New("not valid JSON")
	}
	if in.Type != "service_account" {
		return nil, errors.New("not a service-account key (google-services.json belongs in the apps, not here)")
	}
	if !projectRe.MatchString(in.ProjectID) || in.Email == "" || !strings.HasPrefix(in.TokenURI, "https://") {
		return nil, errors.New("project_id, client_email or token_uri is missing or invalid")
	}
	block, _ := pem.Decode([]byte(in.PrivateKey))
	if block == nil {
		return nil, errors.New("private_key is not PEM")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, errors.New("private_key cannot be parsed")
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("private_key is not an RSA key")
	}
	return &FCM{project: in.ProjectID, email: in.Email, keyID: in.KeyID, tokenURL: in.TokenURI,
		baseURL: fcmURL, key: key, hc: &http.Client{Timeout: sendTimeout}}, nil
}

// Send implements Sender.
func (f *FCM) Send(ctx context.Context, n Notification) error {
	access, err := f.accessToken(ctx)
	if err != nil {
		return err
	}
	body, err := fcmMessage(n)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		f.baseURL+"/v1/projects/"+f.project+"/messages:send", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+access)
	req.Header.Set("Content-Type", "application/json")
	resp, err := f.hc.Do(req)
	if err != nil {
		return &TemporaryError{Err: err}
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode == http.StatusOK {
		return nil
	}
	var out struct {
		Error struct {
			Status  string `json:"status"`
			Message string `json:"message"`
			Details []struct {
				ErrorCode string `json:"errorCode"`
			} `json:"details"`
		} `json:"error"`
	}
	_ = json.Unmarshal(data, &out)
	code := out.Error.Status
	for _, d := range out.Error.Details {
		if d.ErrorCode != "" {
			code = d.ErrorCode
		}
	}
	failure := fmt.Errorf("fcm: %d %s: %s", resp.StatusCode, code, out.Error.Message)
	switch {
	case code == "UNREGISTERED" || code == "SENDER_ID_MISMATCH":
		return ErrUnregistered
	case resp.StatusCode == http.StatusUnauthorized:
		f.forget(access)
		return &TemporaryError{Err: failure}
	case resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500:
		return &TemporaryError{Err: failure, After: retryAfter(resp)}
	}
	return failure
}

// fcmMessage builds a data-only message: expo-notifications shows it itself, with the
// conversation as the notification's id, so it replaces and clears like a local one.
func fcmMessage(n Notification) ([]byte, error) {
	tap, err := json.Marshal(map[string]string{"conversationId": n.ConversationID})
	if err != nil {
		return nil, err
	}
	data := map[string]string{"title": n.Title, "message": n.Body, "tag": n.ConversationID,
		"body": string(tap), "channelId": channelSilent, "color": accent, "vibrate": vibration,
		"badge": strconv.Itoa(max(n.Badge, 0))}
	if n.Sound {
		data["channelId"], data["sound"] = channelSound, soundFile
	}
	return json.Marshal(map[string]any{"message": map[string]any{
		"token": n.Token, "data": data,
		"android": map[string]string{"priority": "HIGH", "ttl": fcmTTL}}})
}

func retryAfter(resp *http.Response) time.Duration {
	s, err := strconv.Atoi(resp.Header.Get("Retry-After"))
	if err != nil || s < 0 {
		return 0
	}
	return min(time.Duration(s)*time.Second, time.Hour)
}

func (f *FCM) forget(access string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.access == access {
		f.access = ""
	}
}

// accessToken returns a cached OAuth token, or exchanges a signed JWT for a new one (RFC 7523).
func (f *FCM) accessToken(ctx context.Context) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	now := time.Now()
	if f.access != "" && now.Before(f.expires) {
		return f.access, nil
	}
	assertion, err := f.assertion(now)
	if err != nil {
		return "", err
	}
	form := url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"}, "assertion": {assertion}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, f.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := f.hc.Do(req)
	if err != nil {
		return "", &TemporaryError{Err: err}
	}
	defer resp.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
		Error       string `json:"error"`
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&out)
	if resp.StatusCode != http.StatusOK || err != nil || out.AccessToken == "" {
		// Retried even when the key was rejected: a wrong clock or key is fixed by the operator.
		return "", &TemporaryError{Err: fmt.Errorf("fcm sign-in: %d %s", resp.StatusCode, out.Error)}
	}
	f.access = out.AccessToken
	f.expires = now.Add(time.Duration(out.ExpiresIn)*time.Second - time.Minute)
	return f.access, nil
}

func (f *FCM) assertion(now time.Time) (string, error) {
	header, err := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": f.keyID})
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{"iss": f.email, "scope": fcmScope, "aud": f.tokenURL,
		"iat": now.Unix(), "exp": now.Add(time.Hour).Unix()})
	if err != nil {
		return "", err
	}
	enc := base64.RawURLEncoding
	unsigned := enc.EncodeToString(header) + "." + enc.EncodeToString(claims)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, f.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	return unsigned + "." + enc.EncodeToString(sig), nil
}
