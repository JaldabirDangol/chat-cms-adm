// Package avatars stores the profile pictures users upload (docs/api/profile-v1.md).
package avatars

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/livewins"
	"lqz/api/internal/media"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
)

// Limits.
const (
	MaxUploadBytes   = 2 << 20
	changeLimit      = 20
	changeLimitEvery = 10 * time.Minute
)

var (
	// ErrTooLarge is returned for pictures over MaxUploadBytes.
	ErrTooLarge = httpx.Errorf(http.StatusRequestEntityTooLarge, httpx.CodeValidation,
		"This picture is too large. The limit is 2 MB.")
	errRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
		Message: "Too many picture changes. Please wait a few minutes."}
)

// Service replaces, removes and serves profile pictures.
type Service struct {
	pool    *pgxpool.Pool
	store   storage.Store
	log     *slog.Logger
	limiter *auth.Limiter
}

// NewService creates a service. Files share the attachment store (ids are random UUIDs).
func NewService(pool *pgxpool.Pool, store storage.Store, log *slog.Logger) *Service {
	return &Service{pool: pool, store: store, log: log, limiter: auth.NewLimiter(changeLimit, changeLimitEvery)}
}

// Set replaces u's picture with data (an image) and returns the updated user.
func (s *Service) Set(ctx context.Context, u users.User, data []byte) (users.User, error) {
	if ok, _ := s.limiter.Allow(u.ID); !ok {
		return users.User{}, errRateLimited
	}
	if len(data) > MaxUploadBytes {
		return users.User{}, ErrTooLarge
	}
	notImage := httpx.Validation("Choose a photo: JPEG, PNG, GIF or WebP.")
	f, err := media.Inspect(data)
	if errors.Is(err, media.ErrNotAllowed) || (err == nil && f.Kind != media.KindImage) {
		return users.User{}, notImage
	}
	if err != nil {
		return users.User{}, httpx.Validation("This picture could not be read.")
	}
	var (
		row     sqlc.User
		fileID  string
		oldFile *string
	)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		old, err := q.LockUserAvatar(ctx, u.ID)
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, "SELECT gen_random_uuid()::text").Scan(&fileID); err != nil {
			return err
		}
		ct := f.ContentType
		r, err := q.SetUserAvatarFile(ctx, sqlc.SetUserAvatarFileParams{FileID: fileID, ContentType: &ct, ID: u.ID})
		if err != nil {
			return err
		}
		if err := s.store.Put(fileID, f.Data); err != nil {
			return fmt.Errorf("store avatar: %w", err)
		}
		row, oldFile = r, old
		return nil
	})
	if err != nil {
		if fileID != "" {
			_ = s.store.Delete(fileID)
		}
		return users.User{}, err
	}
	s.deleteFile(oldFile)
	return users.FromRow(row), nil
}

// Remove drops u's uploaded picture (back to Google's or none). Removing nothing is fine.
func (s *Service) Remove(ctx context.Context, u users.User) (users.User, error) {
	if ok, _ := s.limiter.Allow(u.ID); !ok {
		return users.User{}, errRateLimited
	}
	var (
		row     sqlc.User
		oldFile *string
	)
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		old, err := q.LockUserAvatar(ctx, u.ID)
		if err != nil {
			return err
		}
		r, err := q.ClearUserAvatarFile(ctx, u.ID)
		if err != nil {
			return err
		}
		row, oldFile = r, old
		return nil
	})
	if err != nil {
		return users.User{}, err
	}
	s.deleteFile(oldFile)
	return users.FromRow(row), nil
}

func (s *Service) deleteFile(id *string) {
	if id == nil {
		return
	}
	if err := s.store.Delete(*id); err != nil {
		s.log.Warn("delete old avatar", "file", *id, "err", err)
	}
}

// File is an open picture.
type File struct {
	ContentType string
	Body        io.ReadCloser
}

// Open returns picture id for viewer: agents see anyone's, customers their own and
// those of players in the live wins shown to them; anything else is 404.
func (s *Service) Open(ctx context.Context, viewer users.User, id string) (File, error) {
	if !httpx.IsUUID(id) {
		return File{}, httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	q := sqlc.New(s.pool)
	r, err := q.GetAvatarFile(ctx, &id)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, httpx.ErrNotFound
	}
	if err != nil {
		return File{}, err
	}
	if !viewer.IsAgent() && viewer.ID != r.UserID {
		shown, err := q.CustomerInLiveWins(ctx, sqlc.CustomerInLiveWinsParams{
			RowLimit: livewins.PublicLimit, CustomerID: r.UserID})
		if err != nil {
			return File{}, err
		}
		if !shown {
			return File{}, httpx.ErrNotFound
		}
	}
	body, err := s.store.Open(id)
	if err != nil {
		return File{}, fmt.Errorf("open avatar %s: %w", id, err)
	}
	ct := "application/octet-stream"
	if r.AvatarContentType != nil {
		ct = *r.AvatarContentType
	}
	return File{ContentType: ct, Body: body}, nil
}
