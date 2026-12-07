// Package mail builds plain-text emails and sends them over SMTP (docs/api/outreach-v1.md).
// Only the standard library: any provider with SMTP works (DECISIONS.md, 2026-12-07).
package mail

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"mime"
	"net"
	netmail "net/mail"
	"net/smtp"
	"net/textproto"
	"strconv"
	"strings"
	"time"
)

// Message is one email to one person.
type Message struct {
	To             string
	Subject        string
	Body           string // plain text; lines end with \n
	UnsubscribeURL string // link and List-Unsubscribe header
}

// Sender sends one message.
type Sender interface {
	Send(ctx context.Context, m Message) error
}

// PermanentError is a refusal that retrying won't fix (an SMTP 5xx reply, a bad address).
type PermanentError struct{ Err error }

func (e *PermanentError) Error() string { return e.Err.Error() }
func (e *PermanentError) Unwrap() error { return e.Err }

// IsPermanent reports whether err is a PermanentError.
func IsPermanent(err error) bool {
	var p *PermanentError
	return errors.As(err, &p)
}

// SMTP sends through one mail server. TLS is required (STARTTLS, or from the start on port
// 465) except for a server on localhost.
type SMTP struct {
	Host     string
	Port     int
	Username string
	Password string
	From     string // address
	FromName string // display name
	Timeout  time.Duration
}

// Send delivers m, or returns an error (PermanentError when the server refused it for good).
func (s *SMTP) Send(ctx context.Context, m Message) error {
	raw, err := Build(s.From, s.FromName, m, time.Now())
	if err != nil {
		return &PermanentError{err}
	}
	timeout := s.Timeout
	if timeout == 0 {
		timeout = 30 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	addr := net.JoinHostPort(s.Host, strconv.Itoa(s.Port))
	d := &net.Dialer{}
	var conn net.Conn
	if s.Port == 465 {
		conn, err = (&tls.Dialer{NetDialer: d, Config: &tls.Config{ServerName: s.Host, MinVersion: tls.VersionTLS12}}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = d.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("connect to %s: %w", addr, err)
	}
	defer conn.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}
	c, err := smtp.NewClient(conn, s.Host)
	if err != nil {
		return fmt.Errorf("smtp greeting: %w", err)
	}
	defer c.Close()
	if s.Port != 465 {
		if ok, _ := c.Extension("STARTTLS"); ok {
			if err := c.StartTLS(&tls.Config{ServerName: s.Host, MinVersion: tls.VersionTLS12}); err != nil {
				return fmt.Errorf("starttls: %w", err)
			}
		} else if !isLocal(s.Host) {
			return &PermanentError{fmt.Errorf("%s does not offer STARTTLS; refusing to send without TLS", s.Host)}
		}
	}
	if s.Username != "" {
		if err := c.Auth(smtp.PlainAuth("", s.Username, s.Password, s.Host)); err != nil {
			return classify("smtp auth", err)
		}
	}
	if err := c.Mail(s.From); err != nil {
		return classify("smtp MAIL FROM", err)
	}
	if err := c.Rcpt(m.To); err != nil {
		return classify("smtp RCPT TO", err)
	}
	w, err := c.Data()
	if err != nil {
		return classify("smtp DATA", err)
	}
	if _, err := w.Write(raw); err != nil {
		return fmt.Errorf("smtp write: %w", err)
	}
	if err := w.Close(); err != nil {
		return classify("smtp end of data", err)
	}
	return c.Quit()
}

func isLocal(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// classify marks 5xx replies as permanent.
func classify(step string, err error) error {
	var te *textproto.Error
	if errors.As(err, &te) && te.Code >= 500 {
		return &PermanentError{fmt.Errorf("%s: %w", step, err)}
	}
	return fmt.Errorf("%s: %w", step, err)
}

// Build renders m as an RFC 5322 message: UTF-8 plain text, base64 body, one-click
// unsubscribe headers.
func Build(from, fromName string, m Message, now time.Time) ([]byte, error) {
	if a, err := netmail.ParseAddress(m.To); err != nil || a.Address != m.To {
		return nil, fmt.Errorf("invalid recipient %q", m.To)
	}
	for _, v := range []string{from, fromName, m.Subject, m.UnsubscribeURL} {
		if strings.ContainsAny(v, "\r\n") {
			return nil, errors.New("header value contains a line break")
		}
	}
	domain := from[strings.LastIndexByte(from, '@')+1:]
	var b bytes.Buffer
	h := func(k, v string) { b.WriteString(k); b.WriteString(": "); b.WriteString(v); b.WriteString("\r\n") }
	h("From", (&netmail.Address{Name: fromName, Address: from}).String())
	h("To", m.To)
	h("Subject", mime.QEncoding.Encode("utf-8", m.Subject))
	h("Date", now.Format(time.RFC1123Z))
	h("Message-ID", "<"+rand.Text()+"@"+domain+">")
	h("MIME-Version", "1.0")
	h("Content-Type", "text/plain; charset=utf-8")
	h("Content-Transfer-Encoding", "base64")
	if m.UnsubscribeURL != "" {
		h("List-Unsubscribe", "<"+m.UnsubscribeURL+">")
		h("List-Unsubscribe-Post", "List-Unsubscribe=One-Click")
	}
	b.WriteString("\r\n")
	body := strings.ReplaceAll(m.Body, "\r\n", "\n")
	body = strings.ReplaceAll(body, "\n", "\r\n")
	enc := base64.StdEncoding.EncodeToString([]byte(body))
	for len(enc) > 76 {
		b.WriteString(enc[:76])
		b.WriteString("\r\n")
		enc = enc[76:]
	}
	b.WriteString(enc)
	b.WriteString("\r\n")
	return b.Bytes(), nil
}
