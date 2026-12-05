package storage

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"lqz/api/internal/config"
	"lqz/api/internal/httpx"
)

// Spaces stores files in a private DigitalOcean Spaces bucket through the S3 API, signed with
// AWS Signature Version 4. Objects are written with a private ACL and are only ever read by
// the API, which authorizes each download (no public or pre-signed URLs).
//
// Implemented on the standard library to avoid pulling in an SDK for three calls.
type Spaces struct {
	cfg    config.SpacesConfig
	client *http.Client
	now    func() time.Time
}

// NewSpaces returns a Spaces store. Requests use virtual-host style:
// https://<bucket>.<region>.digitaloceanspaces.com/<prefix><id>.
func NewSpaces(cfg config.SpacesConfig) *Spaces {
	return &Spaces{cfg: cfg, client: &http.Client{Timeout: 2 * time.Minute}, now: time.Now}
}

func (s *Spaces) objectURL(id string) (string, error) {
	if !httpx.IsUUID(id) {
		return "", fs.ErrNotExist
	}
	u, err := url.Parse(s.cfg.Endpoint)
	if err != nil {
		return "", err
	}
	u.Host = s.cfg.Bucket + "." + u.Host
	u.Path = "/" + strings.TrimPrefix(s.cfg.Prefix, "/") + id
	return u.String(), nil
}

func (s *Spaces) do(method, id string, body []byte, extra http.Header) (*http.Response, error) {
	u, err := s.objectURL(id)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(context.Background(), method, u, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	for k, v := range extra {
		req.Header[k] = v
	}
	req.ContentLength = int64(len(body))
	if len(body) == 0 {
		req.Body = http.NoBody
	}
	sign(req, body, s.cfg.Key, s.cfg.Secret, s.cfg.Region, s.now().UTC())
	return s.client.Do(req)
}

// Put uploads a private object.
func (s *Spaces) Put(id string, data []byte) error {
	h := http.Header{}
	h.Set("X-Amz-Acl", "private")
	h.Set("Content-Type", "application/octet-stream")
	res, err := s.do(http.MethodPut, id, data, h)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return spacesError("put", res)
	}
	return nil
}

// Open streams an object.
func (s *Spaces) Open(id string) (io.ReadCloser, error) {
	res, err := s.do(http.MethodGet, id, nil, nil)
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusNotFound {
		res.Body.Close()
		return nil, fs.ErrNotExist
	}
	if res.StatusCode != http.StatusOK {
		defer res.Body.Close()
		return nil, spacesError("get", res)
	}
	return res.Body, nil
}

// Delete removes an object (missing is fine: S3 returns 204 either way).
func (s *Spaces) Delete(id string) error {
	res, err := s.do(http.MethodDelete, id, nil, nil)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 && res.StatusCode != http.StatusNotFound {
		return spacesError("delete", res)
	}
	return nil
}

func spacesError(op string, res *http.Response) error {
	b, _ := io.ReadAll(io.LimitReader(res.Body, 512))
	return fmt.Errorf("spaces %s: %s: %s", op, res.Status, strings.TrimSpace(string(b)))
}

// --- AWS Signature Version 4 -------------------------------------------------

func sha256Hex(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

func hmacSHA256(key []byte, data string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(data))
	return m.Sum(nil)
}

// sign adds x-amz-date, x-amz-content-sha256 and Authorization headers to req. Every header
// already set on req is signed, plus host.
func sign(req *http.Request, body []byte, key, secret, region string, now time.Time) {
	amzDate := now.Format("20060102T150405Z")
	date := now.Format("20060102")
	payloadHash := sha256Hex(body)
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	headers := map[string]string{"host": req.URL.Host}
	for k, v := range req.Header {
		headers[strings.ToLower(k)] = strings.Join(v, ",")
	}
	names := make([]string, 0, len(headers))
	for k := range headers {
		names = append(names, k)
	}
	sort.Strings(names)
	var canonHeaders strings.Builder
	for _, k := range names {
		canonHeaders.WriteString(k + ":" + strings.TrimSpace(headers[k]) + "\n")
	}
	signed := strings.Join(names, ";")

	canonical := strings.Join([]string{
		req.Method,
		req.URL.EscapedPath(),
		canonicalQuery(req.URL.Query()),
		canonHeaders.String(),
		signed,
		payloadHash,
	}, "\n")
	scope := date + "/" + region + "/s3/aws4_request"
	toSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + sha256Hex([]byte(canonical))

	k := hmacSHA256([]byte("AWS4"+secret), date)
	k = hmacSHA256(k, region)
	k = hmacSHA256(k, "s3")
	k = hmacSHA256(k, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(k, toSign))
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+key+"/"+scope+
		", SignedHeaders="+signed+", Signature="+sig)
}

func canonicalQuery(q url.Values) string {
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var parts []string
	for _, k := range keys {
		vs := append([]string(nil), q[k]...)
		sort.Strings(vs)
		for _, v := range vs {
			parts = append(parts, awsEscape(k)+"="+awsEscape(v))
		}
	}
	return strings.Join(parts, "&")
}

func awsEscape(s string) string {
	return strings.ReplaceAll(url.QueryEscape(s), "+", "%20")
}
