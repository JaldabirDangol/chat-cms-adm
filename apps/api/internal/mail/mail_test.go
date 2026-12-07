package mail

import (
	"encoding/base64"
	"errors"
	"net"
	"net/textproto"
	"strings"
	"testing"
	"time"
)

func TestBuild(t *testing.T) {
	raw, err := Build("support@example.com", "Lucy Queen Zone", Message{
		To: "player@example.com", Subject: "Hi Ana — we miss you",
		Body: "Line one\nLine two", UnsubscribeURL: "https://lqz.example/api/email/unsubscribe?t=abc",
	}, time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	s := string(raw)
	head, body, ok := strings.Cut(s, "\r\n\r\n")
	if !ok {
		t.Fatal("no header/body split")
	}
	for _, want := range []string{
		`From: "Lucy Queen Zone" <support@example.com>`,
		"To: player@example.com",
		"Subject: =?utf-8?q?Hi_Ana_=E2=80=94_we_miss_you?=",
		"Content-Type: text/plain; charset=utf-8",
		"List-Unsubscribe: <https://lqz.example/api/email/unsubscribe?t=abc>",
		"List-Unsubscribe-Post: List-Unsubscribe=One-Click",
		"@example.com>",
	} {
		if !strings.Contains(head, want) {
			t.Errorf("header missing %q in:\n%s", want, head)
		}
	}
	dec, err := base64.StdEncoding.DecodeString(strings.ReplaceAll(body, "\r\n", ""))
	if err != nil || string(dec) != "Line one\r\nLine two" {
		t.Fatalf("body = %q, %v", dec, err)
	}
}

func TestBuildRejectsInjection(t *testing.T) {
	cases := []Message{
		{To: "a@example.com\r\nBcc: x@example.com", Subject: "s", Body: "b"},
		{To: "Name <a@example.com>", Subject: "s", Body: "b"},
		{To: "a@example.com", Subject: "s\r\nBcc: x@example.com", Body: "b"},
	}
	for _, m := range cases {
		if _, err := Build("s@example.com", "S", m, time.Now()); err == nil {
			t.Errorf("accepted %+v", m)
		}
	}
}

func TestClassify(t *testing.T) {
	if !IsPermanent(classify("rcpt", &textproto.Error{Code: 550, Msg: "no such user"})) {
		t.Error("5xx should be permanent")
	}
	if IsPermanent(classify("rcpt", &textproto.Error{Code: 451, Msg: "try later"})) {
		t.Error("4xx should be temporary")
	}
	if IsPermanent(classify("rcpt", errors.New("connection reset"))) {
		t.Error("network errors should be temporary")
	}
}

// fakeSMTP accepts one message on localhost without TLS and returns what it received.
func fakeSMTP(t *testing.T, host string, rcptCode int) (port int, got <-chan string) {
	t.Helper()
	ln, err := net.Listen("tcp", net.JoinHostPort(host, "0"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	out := make(chan string, 1)
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		tp := textproto.NewConn(conn)
		_ = tp.PrintfLine("220 fake ready")
		var data strings.Builder
		for {
			line, err := tp.ReadLine()
			if err != nil {
				out <- data.String()
				return
			}
			cmd := strings.ToUpper(strings.Fields(line + " x")[0])
			switch cmd {
			case "EHLO", "HELO":
				_ = tp.PrintfLine("250 fake")
			case "RCPT":
				_ = tp.PrintfLine("%d rcpt", rcptCode)
			case "DATA":
				_ = tp.PrintfLine("354 go on")
				lines, _ := tp.ReadDotLines()
				data.WriteString(strings.Join(lines, "\n"))
				_ = tp.PrintfLine("250 queued")
			case "QUIT":
				_ = tp.PrintfLine("221 bye")
				out <- data.String()
				return
			default:
				_ = tp.PrintfLine("250 ok")
			}
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port, out
}

func TestSMTPSend(t *testing.T) {
	port, got := fakeSMTP(t, "127.0.0.1", 250)
	s := &SMTP{Host: "127.0.0.1", Port: port, From: "support@example.com", FromName: "LQZ", Timeout: 5 * time.Second}
	if err := s.Send(t.Context(), Message{To: "p@example.com", Subject: "Hi", Body: "Hello"}); err != nil {
		t.Fatal(err)
	}
	if msg := <-got; !strings.Contains(msg, "To: p@example.com") || !strings.Contains(msg, "Subject: Hi") {
		t.Errorf("server got %q", msg)
	}
}

func TestSMTPRefused(t *testing.T) {
	port, _ := fakeSMTP(t, "127.0.0.1", 550)
	s := &SMTP{Host: "127.0.0.1", Port: port, From: "support@example.com", Timeout: 5 * time.Second}
	err := s.Send(t.Context(), Message{To: "p@example.com", Subject: "Hi", Body: "Hello"})
	if !IsPermanent(err) {
		t.Fatalf("550 should be permanent, got %v", err)
	}
}

func TestSMTPRefusesPlainTextToRemoteHost(t *testing.T) {
	// Only localhost may skip TLS. 127.0.0.2 is loopback too (Linux), but isn't on that list,
	// so it stands in for a remote server that doesn't offer STARTTLS.
	port, got := fakeSMTP(t, "127.0.0.2", 250)
	s := &SMTP{Host: "127.0.0.2", Port: port, From: "support@example.com", Timeout: 2 * time.Second}
	err := s.Send(t.Context(), Message{To: "p@example.com", Subject: "Hi", Body: "Hello"})
	if !IsPermanent(err) || !strings.Contains(err.Error(), "STARTTLS") {
		t.Fatalf("want a STARTTLS refusal, got %v", err)
	}
	if msg := <-got; msg != "" {
		t.Errorf("message was sent: %q", msg)
	}
}
