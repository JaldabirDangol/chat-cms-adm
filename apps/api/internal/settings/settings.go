// Package settings keeps the team-wide settings and runs chat history retention
// (docs/api/settings-v1.md).
package settings

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
)

// RetentionChoices are the allowed chat history limits, in months.
var RetentionChoices = []int{3, 6, 12, 24}

const purgeBatch = 500

// Settings are the team-wide settings.
type Settings struct {
	ChatRetentionMonths *int       `json:"chatRetentionMonths"`
	LiveWinsBanner      bool       `json:"liveWinsBanner"`
	UpdatedAt           *time.Time `json:"updatedAt"`
	UpdatedBy           *Person    `json:"updatedBy"`
}

// Person names who changed the settings last.
type Person struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Service reads and changes settings and deletes expired chat history.
type Service struct {
	pool  *pgxpool.Pool
	store storage.Store
	log   *slog.Logger
}

// NewService creates a settings service; store holds the attachment files.
func NewService(pool *pgxpool.Pool, store storage.Store, log *slog.Logger) *Service {
	return &Service{pool: pool, store: store, log: log}
}

// Get returns the current settings.
func (s *Service) Get(ctx context.Context) (Settings, error) {
	r, err := sqlc.New(s.pool).GetSettings(ctx)
	if err != nil {
		return Settings{}, err
	}
	out := Settings{LiveWinsBanner: r.LiveWinsBanner}
	if r.ChatRetentionMonths != nil {
		m := int(*r.ChatRetentionMonths)
		out.ChatRetentionMonths = &m
	}
	if r.UpdatedAt != nil {
		t := r.UpdatedAt.UTC()
		out.UpdatedAt = &t
	}
	if r.UpdatedBy != nil && r.UpdatedByName != nil {
		out.UpdatedBy = &Person{ID: *r.UpdatedBy, Name: *r.UpdatedByName}
	}
	return out, nil
}

// SetChatRetention sets the chat history limit in months (nil = keep forever).
func (s *Service) SetChatRetention(ctx context.Context, by users.User, months *int) (Settings, error) {
	var stored *int32
	if months != nil {
		ok := false
		for _, c := range RetentionChoices {
			ok = ok || *months == c
		}
		if !ok {
			return Settings{}, httpx.Validation("months must be 3, 6, 12, 24 or null.")
		}
		m := int32(*months)
		stored = &m
	}
	if err := sqlc.New(s.pool).SetChatRetention(ctx, sqlc.SetChatRetentionParams{Months: stored, UpdatedBy: &by.ID}); err != nil {
		return Settings{}, err
	}
	s.log.Info("chat retention changed", "agent", by.ID, "months", months)
	return s.Get(ctx)
}

// SetLiveWinsBanner turns the website's live wins banner on or off (docs/api/live-wins-v1.md).
func (s *Service) SetLiveWinsBanner(ctx context.Context, by users.User, enabled bool) (Settings, error) {
	if err := sqlc.New(s.pool).SetLiveWinsBanner(ctx, sqlc.SetLiveWinsBannerParams{Enabled: enabled, UpdatedBy: &by.ID}); err != nil {
		return Settings{}, err
	}
	s.log.Info("live wins banner changed", "agent", by.ID, "enabled", enabled)
	return s.Get(ctx)
}

// Cutoff is the time before which messages are deleted for a limit of months.
func Cutoff(now time.Time, months int) time.Time {
	return now.AddDate(0, -months, 0)
}

// PurgeExpired deletes messages (and their attachment files) older than the configured limit.
// It does nothing when retention is off. It returns how many messages were deleted.
func (s *Service) PurgeExpired(ctx context.Context, now time.Time) (int, error) {
	cfg, err := s.Get(ctx)
	if err != nil || cfg.ChatRetentionMonths == nil {
		return 0, err
	}
	before := Cutoff(now, *cfg.ChatRetentionMonths)
	total := 0
	for {
		var files []string
		var n int64
		err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			q := sqlc.New(tx)
			ids, err := q.ListExpiredMessages(ctx, sqlc.ListExpiredMessagesParams{Before: before, RowLimit: purgeBatch})
			if err != nil || len(ids) == 0 {
				return err
			}
			if files, err = q.ListAttachmentIDsForMessages(ctx, ids); err != nil {
				return err
			}
			n, err = q.DeleteMessages(ctx, ids)
			return err
		})
		if err != nil {
			return total, err
		}
		// Rows are gone first; files after (best effort, logged), like other deletions.
		for _, id := range files {
			if err := s.store.Delete(id); err != nil {
				s.log.Error("delete expired attachment", "attachment", id, "err", err)
			}
		}
		total += int(n)
		if n < purgeBatch {
			return total, nil
		}
		if ctx.Err() != nil {
			return total, ctx.Err()
		}
	}
}

// RunRetention purges expired chat history every interval until ctx ends; the first run
// is shortly after start.
func (s *Service) RunRetention(ctx context.Context, interval time.Duration) {
	first := time.NewTimer(time.Minute)
	defer first.Stop()
	select {
	case <-ctx.Done():
		return
	case <-first.C:
	}
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		if n, err := s.PurgeExpired(ctx, time.Now()); err != nil && ctx.Err() == nil {
			s.log.Error("delete expired chat history", "err", err)
		} else if n > 0 {
			s.log.Info("deleted expired chat history", "messages", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
