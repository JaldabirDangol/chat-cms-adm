// Package outreach messages quiet players by chat or email, keeps the team's saved texts and
// records email opt-outs (docs/api/outreach-v1.md).
package outreach

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/mail"
	"lqz/api/internal/users"
)

// Rules of the contract.
const (
	MinQuietDays  = 15
	CooldownDays  = 15
	MaxRecipients = 50
	MaxTemplates  = 50

	maxTitleRunes   = 60
	maxSubjectRunes = 150
	maxNameRunes    = 60 // {name} is cut to this length
	namePlaceholder = "{name}"

	SendLimit  = 10
	SendWindow = time.Minute
)

// Channels.
const (
	ChannelChat  = "chat"
	ChannelEmail = "email"
)

// Result statuses and skip reasons.
const (
	StatusSent    = "sent"
	StatusQueued  = "queued"
	StatusSkipped = "skipped"

	ReasonNotFound        = "not_found"
	ReasonNotQuiet        = "not_quiet"
	ReasonReachedRecently = "reached_recently"
	ReasonUnsubscribed    = "unsubscribed"
)

var errRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
	Message: "Too many sends. Wait a minute and try again."}

// Service implements outreach.
type Service struct {
	pool        *pgxpool.Pool
	chat        *chat.Service
	mailer      mail.Sender // nil: email is off
	supportName string
	publicURL   string
	log         *slog.Logger
	limiter     *auth.Limiter
	wake        chan struct{}
}

// NewService returns the service; mailer nil turns email off.
func NewService(pool *pgxpool.Pool, chatSvc *chat.Service, mailer mail.Sender, supportName, publicURL string, log *slog.Logger) *Service {
	return &Service{pool: pool, chat: chatSvc, mailer: mailer, supportName: supportName,
		publicURL: strings.TrimRight(publicURL, "/"), log: log,
		limiter: auth.NewLimiter(SendLimit, SendWindow), wake: make(chan struct{}, 1)}
}

// EmailEnabled reports whether email can be sent.
func (s *Service) EmailEnabled() bool { return s.mailer != nil }

// Config is the contract type OutreachConfig.
type Config struct {
	Email         bool `json:"email"`
	MinQuietDays  int  `json:"minQuietDays"`
	CooldownDays  int  `json:"cooldownDays"`
	MaxRecipients int  `json:"maxRecipients"`
}

// Config returns the rules the screens show.
func (s *Service) Config() Config {
	return Config{Email: s.EmailEnabled(), MinQuietDays: MinQuietDays, CooldownDays: CooldownDays,
		MaxRecipients: MaxRecipients}
}

// Input is the body of POST /api/agent/outreach.
type Input struct {
	Channel     string   `json:"channel"`
	CustomerIDs []string `json:"customerIds"`
	Subject     *string  `json:"subject"`
	Body        string   `json:"body"`
}

// Result is the contract type OutreachResult.
type Result struct {
	CustomerID string  `json:"customerId"`
	Status     string  `json:"status"`
	Reason     *string `json:"reason"`
}

// Send reaches each customer in in.CustomerIDs on in.Channel, checking the rules per customer.
func (s *Service) Send(ctx context.Context, agent users.User, in Input, now time.Time) ([]Result, error) {
	ids, subject, body, err := s.validate(in)
	if err != nil {
		return nil, err
	}
	if ok, _ := s.limiter.Allow(agent.ID); !ok {
		return nil, errRateLimited
	}
	results := make([]Result, 0, len(ids))
	queued := false
	for _, id := range ids {
		r, err := s.sendOne(ctx, agent, in.Channel, id, subject, body, now)
		if err != nil {
			return nil, err
		}
		queued = queued || r.Status == StatusQueued
		results = append(results, r)
	}
	if queued {
		select {
		case s.wake <- struct{}{}:
		default:
		}
	}
	return results, nil
}

func (s *Service) validate(in Input) (ids []string, subject *string, body string, err error) {
	switch in.Channel {
	case ChannelChat:
		if in.Subject != nil {
			return nil, nil, "", httpx.Validation("A chat message has no subject.")
		}
	case ChannelEmail:
		if !s.EmailEnabled() {
			return nil, nil, "", httpx.Validation("Email is not set up on the server.")
		}
		if in.Subject == nil {
			return nil, nil, "", httpx.Validation("An email needs a subject.")
		}
		sub, err := validateSubject(*in.Subject, true)
		if err != nil {
			return nil, nil, "", err
		}
		if room(sub, maxSubjectRunes) < 0 {
			return nil, nil, "", httpx.Validation("Subject is too long once {name} is filled in.")
		}
		subject = &sub
	default:
		return nil, nil, "", httpx.Validation("channel must be chat or email.")
	}
	if len(in.CustomerIDs) < 1 || len(in.CustomerIDs) > MaxRecipients {
		return nil, nil, "", httpx.Validation("Pick between 1 and %d players.", MaxRecipients)
	}
	seen := map[string]bool{}
	for _, id := range in.CustomerIDs {
		if !httpx.IsUUID(id) {
			return nil, nil, "", httpx.Validation("customerIds must be UUIDs.")
		}
		id = strings.ToLower(id)
		if seen[id] {
			return nil, nil, "", httpx.Validation("customerIds has a duplicate.")
		}
		seen[id] = true
		ids = append(ids, id)
	}
	if body, err = chat.ValidateBody(in.Body, false); err != nil {
		return nil, nil, "", err
	}
	if room(body, chat.MaxBodyRunes) < 0 {
		return nil, nil, "", httpx.Validation("Message is too long once {name} is filled in.")
	}
	return ids, subject, body, nil
}

// room is how many characters are left under limit when every {name} is the longest name.
func room(text string, limit int) int {
	n := utf8.RuneCountInString(text) +
		strings.Count(text, namePlaceholder)*(maxNameRunes-utf8.RuneCountInString(namePlaceholder))
	return limit - n
}

func (s *Service) sendOne(ctx context.Context, agent users.User, channel, id string, subject *string, body string, now time.Time) (Result, error) {
	res := Result{CustomerID: id}
	skip := func(reason string) (Result, error) {
		res.Status, res.Reason = StatusSkipped, &reason
		return res, nil
	}
	var (
		msg  chat.Message
		conv chat.Ref
		sent bool
	)
	reason := ""
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		t, err := q.LockOutreachTarget(ctx, sqlc.LockOutreachTargetParams{Channel: channel, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			reason = ReasonNotFound
			return nil
		}
		if err != nil {
			return err
		}
		cutoff := now.AddDate(0, 0, -MinQuietDays)
		switch {
		case t.LastMessageAt == nil || t.LastMessageAt.After(cutoff):
			reason = ReasonNotQuiet
			return nil
		case t.LastReachedAt != nil && t.LastReachedAt.After(now.AddDate(0, 0, -CooldownDays)):
			reason = ReasonReachedRecently
			return nil
		case channel == ChannelEmail && t.Unsubscribed:
			reason = ReasonUnsubscribed
			return nil
		}
		text := personalize(body, t.DisplayName)
		p := sqlc.InsertOutreachParams{CustomerID: t.ID, AgentID: &agent.ID, Channel: channel, Body: text}
		if channel == ChannelChat {
			conv = chat.Ref{ID: t.ConversationID, CustomerID: t.ID}
			if msg, err = s.chat.SendInTx(ctx, tx, agent, conv, text); err != nil {
				return err
			}
			p.Status, p.SentAt = StatusSent, &now
			sent = true
		} else {
			token := rand.Text()
			sub := personalize(*subject, t.DisplayName)
			p.Status, p.Subject, p.RunAfter, p.UnsubscribeToken = StatusQueued, &sub, &now, &token
		}
		_, err = q.InsertOutreach(ctx, p)
		return err
	})
	if err != nil {
		return res, err
	}
	if reason != "" {
		return skip(reason)
	}
	if sent {
		s.chat.Publish(ctx, conv, msg)
		res.Status = StatusSent
	} else {
		res.Status = StatusQueued
	}
	return res, nil
}

// personalize fills in {name}.
func personalize(text, name string) string {
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) > maxNameRunes {
		name = string([]rune(name)[:maxNameRunes])
	}
	return strings.ReplaceAll(text, namePlaceholder, name)
}

func validateSubject(v string, required bool) (string, error) {
	v = strings.TrimSpace(v)
	n := utf8.RuneCountInString(v)
	if n == 0 && required {
		return "", httpx.Validation("Subject cannot be empty.")
	}
	if !utf8.ValidString(v) || strings.ContainsFunc(v, unicode.IsControl) {
		return "", httpx.Validation("Subject must be one line of text.")
	}
	if n > maxSubjectRunes {
		return "", httpx.Validation("Subject must be at most %d characters.", maxSubjectRunes)
	}
	return v, nil
}

// ---- email worker ----

const (
	batchSize   = 10
	lease       = 2 * time.Minute
	maxAttempts = 5
)

// retryDelays after attempt 1, 2, 3, 4.
var retryDelays = []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour}

// Run sends queued emails every interval (and right after a send) until ctx ends.
func (s *Service) Run(ctx context.Context, interval time.Duration) {
	if !s.EmailEnabled() {
		return
	}
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-s.wake:
		}
		for {
			n, err := s.Deliver(ctx, time.Now())
			if err != nil && ctx.Err() == nil {
				s.log.Error("outreach: email delivery failed", "err", err)
			}
			if err != nil || n < batchSize {
				break
			}
		}
	}
}

// Deliver sends one batch of due emails and returns how many it handled.
func (s *Service) Deliver(ctx context.Context, now time.Time) (int, error) {
	if !s.EmailEnabled() {
		return 0, nil
	}
	q := sqlc.New(s.pool)
	jobs, err := q.ClaimOutreachEmails(ctx, sqlc.ClaimOutreachEmailsParams{
		LeaseUntil: now.Add(lease), Due: now, RowLimit: batchSize})
	if err != nil {
		return 0, err
	}
	for _, j := range jobs {
		if err := s.deliver(ctx, q, j, now); err != nil {
			return len(jobs), err
		}
	}
	return len(jobs), nil
}

func (s *Service) deliver(ctx context.Context, q *sqlc.Queries, j sqlc.ClaimOutreachEmailsRow, now time.Time) error {
	if j.Unsubscribed {
		return q.FailOutreach(ctx, sqlc.FailOutreachParams{ID: j.ID, Error: new("unsubscribed before it was sent")})
	}
	link := s.UnsubscribeURL(deref(j.UnsubscribeToken))
	err := s.mailer.Send(ctx, mail.Message{To: j.Email, Subject: deref(j.Subject),
		Body: j.Body + s.footer(link), UnsubscribeURL: link})
	if err == nil {
		return q.MarkOutreachSent(ctx, sqlc.MarkOutreachSentParams{ID: j.ID, SentAt: &now})
	}
	if ctx.Err() != nil {
		return ctx.Err() // shutting down: the lease expires and the row is tried again
	}
	msg := truncate(err.Error(), 500)
	if mail.IsPermanent(err) || int(j.Attempts) >= maxAttempts {
		s.log.Error("outreach: email not sent", "outreach", j.ID, "attempts", j.Attempts, "err", err)
		return q.FailOutreach(ctx, sqlc.FailOutreachParams{ID: j.ID, Error: &msg})
	}
	s.log.Warn("outreach: email will be retried", "outreach", j.ID, "attempts", j.Attempts, "err", err)
	delay := retryDelays[min(int(j.Attempts), len(retryDelays))-1]
	return q.RetryOutreach(ctx, sqlc.RetryOutreachParams{ID: j.ID, RunAfter: new(now.Add(delay)), Error: &msg})
}

// UnsubscribeURL is the link in an email.
func (s *Service) UnsubscribeURL(token string) string {
	return s.publicURL + "/api/email/unsubscribe?t=" + url.QueryEscape(token)
}

func (s *Service) footer(link string) string {
	return fmt.Sprintf("\n\n—\nYou get this email because you have an account with %s.\nTo stop these emails: %s\n",
		s.supportName, link)
}

// ---- unsubscribe ----

// TokenExists reports whether token belongs to an email we sent.
func (s *Service) TokenExists(ctx context.Context, token string) (bool, error) {
	if !validToken(token) {
		return false, nil
	}
	_, err := sqlc.New(s.pool).GetOutreachByToken(ctx, &token)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

// Unsubscribe records the opt-out of the player the token was sent to. Idempotent.
func (s *Service) Unsubscribe(ctx context.Context, token string) (bool, error) {
	if !validToken(token) {
		return false, nil
	}
	q := sqlc.New(s.pool)
	customerID, err := q.GetOutreachByToken(ctx, &token)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, q.InsertEmailOptout(ctx, customerID)
}

// validToken accepts what rand.Text produces (base32, 26 characters).
func validToken(t string) bool {
	if len(t) != 26 {
		return false
	}
	for _, r := range t {
		if (r < 'A' || r > 'Z') && (r < '2' || r > '7') {
			return false
		}
	}
	return true
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func truncate(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}
