// Package push sends message notifications to the apps while they are closed or in the
// background (docs/api/push-v1.md). Work is queued in push_pending by chat.Service.Send, in the
// message's own transaction, and delivered here by a worker.
package push

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/chat"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

const (
	// Delay gives the recipient time to read the message on an open screen before we push.
	Delay = 3 * time.Second

	maxAttempts  = 5
	batchSize    = 64
	concurrency  = 8
	lease        = 2 * time.Minute // longer than a batch can take
	sendTimeout  = 10 * time.Second
	firstBackoff = 5 * time.Second
	maxBackoff   = 10 * time.Minute
	maxToken     = 4096
	previewRunes = 120
	maxLines     = 6 // unread messages listed in one notification
)

// Notification is one push to one phone.
type Notification struct {
	Token          string
	Title          string
	Body           string
	ConversationID string
	Sound          bool
	// Badge is the app icon count (docs/api/push-v1.md); 0 is sent as 0.
	Badge int
}

// ErrUnregistered: the token will never work again (app uninstalled, token replaced).
var ErrUnregistered = errors.New("push token is not registered")

// TemporaryError is worth retrying, after After if the service said so (0 = our backoff).
type TemporaryError struct {
	Err   error
	After time.Duration
}

func (e *TemporaryError) Error() string { return e.Err.Error() }
func (e *TemporaryError) Unwrap() error { return e.Err }

// Sender delivers one notification (FCM; a fake in tests).
type Sender interface {
	Send(ctx context.Context, n Notification) error
}

// Service registers phones and delivers queued pushes.
type Service struct {
	pool        *pgxpool.Pool
	sender      Sender // nil: push is not configured
	log         *slog.Logger
	supportName string
}

// NewService creates the service. A nil sender turns push off.
func NewService(pool *pgxpool.Pool, sender Sender, supportName string, log *slog.Logger) *Service {
	if supportName == "" {
		supportName = chat.DefaultSupportName
	}
	return &Service{pool: pool, sender: sender, supportName: supportName, log: log}
}

// Enabled reports whether pushes can be sent.
func (s *Service) Enabled() bool { return s.sender != nil }

// Register stores the phone's token for a session, replacing the session's previous one.
func (s *Service) Register(ctx context.Context, sessionID, token string, sound bool) error {
	if token == "" || len(token) > maxToken ||
		strings.ContainsFunc(token, func(r rune) bool { return r <= ' ' || r > '~' }) {
		return httpx.Validation("token must be a push token of 1–%d characters.", maxToken)
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if err := q.ReleasePushToken(ctx, sqlc.ReleasePushTokenParams{Token: token, SessionID: sessionID}); err != nil {
			return err
		}
		return q.UpsertPushDevice(ctx, sqlc.UpsertPushDeviceParams{SessionID: sessionID, Token: token, Sound: sound})
	})
}

// Unregister stops pushes to a session's phone. Idempotent.
func (s *Service) Unregister(ctx context.Context, sessionID string) error {
	return sqlc.New(s.pool).DeletePushDeviceOfSession(ctx, sessionID)
}

// Run delivers due pushes every interval until ctx ends. It returns at once when push is off.
func (s *Service) Run(ctx context.Context, interval time.Duration) {
	if !s.Enabled() {
		return
	}
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		for {
			n, err := s.Deliver(ctx, time.Now())
			if err != nil && ctx.Err() == nil {
				s.log.Error("push: delivery failed", "err", err)
			}
			if err != nil || n < batchSize {
				break
			}
		}
	}
}

// Deliver sends one batch of pushes due at now and returns how many rows it handled.
func (s *Service) Deliver(ctx context.Context, now time.Time) (int, error) {
	jobs, err := sqlc.New(s.pool).ClaimPush(ctx, sqlc.ClaimPushParams{
		LeaseUntil: now.Add(lease), Due: now, RowLimit: batchSize})
	if err != nil {
		return 0, err
	}
	var wg sync.WaitGroup
	slots := make(chan struct{}, concurrency)
	for _, j := range jobs {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			if err := s.deliver(ctx, j, now); err != nil && ctx.Err() == nil {
				// The row stays leased and is tried again later.
				s.log.Error("push: not delivered", "device", j.DeviceID, "err", err)
			}
		})
	}
	wg.Wait()
	return len(jobs), nil
}

func (s *Service) deliver(ctx context.Context, j sqlc.ClaimPushRow, now time.Time) error {
	q := sqlc.New(s.pool)
	finish := func() error {
		return q.FinishPush(ctx, sqlc.FinishPushParams{DeviceID: j.DeviceID, ConversationID: j.ConversationID, Version: j.Version})
	}
	if j.Attempts > maxAttempts { // the process died during the last attempt
		return finish()
	}
	c, err := q.GetPushContent(ctx, sqlc.GetPushContentParams{DeviceID: j.DeviceID, ConversationID: j.ConversationID})
	if errors.Is(err, pgx.ErrNoRows) {
		return finish() // read meanwhile, or signed out
	}
	if err != nil {
		return err
	}
	title := s.supportName
	if c.Role == users.RoleAgent {
		title = c.CustomerName
		if c.Nickname != nil && *c.Nickname != "" {
			title = *c.Nickname
		}
	}
	unread, err := q.ListPushUnread(ctx, sqlc.ListPushUnreadParams{DeviceID: j.DeviceID,
		ConversationID: j.ConversationID, RowLimit: maxLines})
	if err != nil {
		return err
	}
	if len(unread) == 0 { // GetPushContent found one; keep the newest as a fallback
		unread = []sqlc.ListPushUnreadRow{{Body: c.Body, Files: c.Files, Images: c.Images, Total: 1}}
	}
	title, body := summary(title, unread)
	badge, err := q.CountPushBadge(ctx, j.DeviceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return finish() // signed out meanwhile
	}
	if err != nil {
		return err
	}
	sendCtx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()
	err = s.sender.Send(sendCtx, Notification{Token: c.Token, Title: title,
		Body: body, ConversationID: j.ConversationID, Sound: c.Sound, Badge: int(badge)})
	var temp *TemporaryError
	switch {
	case err == nil:
		return finish()
	case errors.Is(err, ErrUnregistered):
		s.log.Info("push: device removed, its token is no longer registered", "device", j.DeviceID)
		if err := q.DeletePushDeviceToken(ctx, sqlc.DeletePushDeviceTokenParams{ID: j.DeviceID, Token: c.Token}); err != nil {
			return err
		}
		return finish() // still there if the phone registered a new token meanwhile
	case errors.As(err, &temp) && j.Attempts < maxAttempts:
		return q.RetryPush(ctx, sqlc.RetryPushParams{DeviceID: j.DeviceID, ConversationID: j.ConversationID,
			Version: j.Version, RunAfter: now.Add(max(temp.After, backoff(int(j.Attempts))))})
	default:
		s.log.Error("push: given up", "device", j.DeviceID, "attempts", j.Attempts, "err", err)
		return finish()
	}
}

// backoff after the nth attempt: 5 s, 20 s, 80 s, …
func backoff(attempt int) time.Duration {
	d := firstBackoff
	for range attempt - 1 {
		d = min(d*4, maxBackoff)
	}
	return d
}

// summary is a Messenger-style notification: every unread message (newest first in rows), one
// line each, oldest first, with the count in the title when there is more than one.
func summary(name string, rows []sqlc.ListPushUnreadRow) (title, body string) {
	total := int(rows[0].Total)
	if total <= 1 {
		return name, preview(rows[0].Body, int(rows[0].Files), int(rows[0].Images))
	}
	lines := make([]string, 0, len(rows)+1)
	if more := total - len(rows); more > 0 {
		lines = append(lines, fmt.Sprintf("+%d earlier %s", more, plural(more, "message", "messages")))
	}
	for i := len(rows) - 1; i >= 0; i-- {
		lines = append(lines, preview(rows[i].Body, int(rows[i].Files), int(rows[i].Images)))
	}
	return fmt.Sprintf("%s · %d new messages", name, total), strings.Join(lines, "\n")
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// preview is the notification text: one line of the message, or what was attached (the same
// words as chat-core's messageSummary, without file names).
func preview(body string, files, images int) string {
	if flat := strings.Join(strings.Fields(body), " "); flat != "" {
		r := []rune(flat)
		if len(r) <= previewRunes {
			return flat
		}
		return strings.TrimRight(string(r[:previewRunes-1]), " ") + "…"
	}
	switch {
	case files == 1 && images == 1:
		return "Sent a photo"
	case files > 0 && files == images:
		return fmt.Sprintf("Sent %d photos", images)
	case files == 1:
		return "Sent a file"
	case files > 1:
		return fmt.Sprintf("Sent %d files", files)
	}
	return "New message"
}
