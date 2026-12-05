package chat

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/media"
	"lqz/api/internal/users"
)

// Attachment limits (docs/api/attachments-v1.md).
const (
	MaxUploadBytes        = 10 << 20
	MaxAttachments        = 10
	UploadLimit           = 30
	UploadWindow          = time.Minute
	StaleUploadAge        = 24 * time.Hour
	staleSweepBatch int32 = 200
)

// Attachment is the contract type Attachment.
type Attachment struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Name        string `json:"name"`
	ContentType string `json:"contentType"`
	Size        int64  `json:"size"`
	Width       *int32 `json:"width"`
	Height      *int32 `json:"height"`
	URL         string `json:"url"`
}

func attachmentFromRow(a sqlc.Attachment) Attachment {
	return Attachment{ID: a.ID, Kind: a.Kind, Name: a.Name, ContentType: a.ContentType, Size: a.SizeBytes,
		Width: a.Width, Height: a.Height, URL: "/api/attachments/" + a.ID}
}

var (
	errAttachmentUnavailable = httpx.Validation("An attachment was not found or was already sent.")
	// ErrUploadTooLarge is returned for uploads over MaxUploadBytes.
	ErrUploadTooLarge = httpx.Errorf(http.StatusRequestEntityTooLarge, httpx.CodeValidation,
		"Files can be up to %d MB.", MaxUploadBytes>>20)
	errUploadRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
		Message: "You are uploading files too quickly. Please wait a moment."}
)

func ptr[T any](v T) *T { return &v }

// validateAttachmentIDs checks 0..MaxAttachments unique UUIDs and lowercases them.
func validateAttachmentIDs(ids []string) ([]string, error) {
	if len(ids) > MaxAttachments {
		return nil, httpx.Validation("A message can have at most %d attachments.", MaxAttachments)
	}
	out := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if !httpx.IsUUID(id) {
			return nil, httpx.Validation("attachmentIds must be attachment ids.")
		}
		id = strings.ToLower(id)
		if seen[id] {
			return nil, httpx.Validation("attachmentIds must not repeat.")
		}
		seen[id] = true
		out = append(out, id)
	}
	return out, nil
}

// withAttachments fills Attachments of msgs with one query.
func (s *Service) withAttachments(ctx context.Context, q *sqlc.Queries, msgs []*Message) error {
	if len(msgs) == 0 {
		return nil
	}
	ids := make([]string, 0, len(msgs))
	byID := make(map[string]*Message, len(msgs))
	for _, m := range msgs {
		m.Attachments = []Attachment{}
		ids = append(ids, m.ID)
		byID[m.ID] = m
	}
	rows, err := q.ListAttachmentsForMessages(ctx, ids)
	if err != nil {
		return err
	}
	for _, r := range rows {
		if r.MessageID == nil {
			continue
		}
		if m := byID[*r.MessageID]; m != nil {
			m.Attachments = append(m.Attachments, attachmentFromRow(r))
		}
	}
	return nil
}

// Upload inspects and stores a file for uploader. It stays the uploader's until a message
// uses it. data must already be limited to MaxUploadBytes by the caller.
func (s *Service) Upload(ctx context.Context, uploader users.User, name string, data []byte) (Attachment, error) {
	if ok, _ := s.uploadLimiter.Allow(uploader.ID); !ok {
		return Attachment{}, errUploadRateLimited
	}
	if len(data) == 0 {
		return Attachment{}, httpx.Validation("The file is empty.")
	}
	if len(data) > MaxUploadBytes {
		return Attachment{}, ErrUploadTooLarge
	}
	f, err := media.Inspect(data)
	if errors.Is(err, media.ErrNotAllowed) {
		return Attachment{}, httpx.Validation("This file type isn't supported. Send images (JPEG, PNG, GIF, WebP), PDF, text or ZIP files.")
	}
	if err != nil {
		return Attachment{}, httpx.Validation("This image could not be read.")
	}
	var row sqlc.Attachment
	// The row and the file are written together: the file is stored before the row commits,
	// and removed again if the commit fails.
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		r, err := sqlc.New(tx).InsertAttachment(ctx, sqlc.InsertAttachmentParams{
			UploaderID: uploader.ID, Kind: f.Kind, ContentType: f.ContentType, Name: media.CleanName(name),
			SizeBytes: int64(len(f.Data)), Width: f.Width, Height: f.Height})
		if err != nil {
			return err
		}
		row = r
		if err := s.store.Put(r.ID, f.Data); err != nil {
			return fmt.Errorf("store attachment: %w", err)
		}
		return nil
	})
	if err != nil {
		if row.ID != "" {
			_ = s.store.Delete(row.ID)
		}
		return Attachment{}, err
	}
	return attachmentFromRow(row), nil
}

// Download is an authorized attachment ready to serve.
type Download struct {
	Attachment
	File io.ReadCloser
}

// OpenAttachment returns the file if viewer may read it: the uploader, any agent once it is
// sent, or the customer of the conversation it was sent in. Everything else → 404.
func (s *Service) OpenAttachment(ctx context.Context, viewer users.User, id string) (Download, error) {
	if !httpx.IsUUID(id) {
		return Download{}, httpx.ErrNotFound
	}
	a, err := sqlc.New(s.pool).GetAttachmentAccess(ctx, strings.ToLower(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Download{}, httpx.ErrNotFound
	}
	if err != nil {
		return Download{}, err
	}
	allowed := a.UploaderID == viewer.ID ||
		(a.MessageID != nil && viewer.IsAgent()) ||
		(a.ConversationCustomerID != nil && *a.ConversationCustomerID == viewer.ID)
	if !allowed {
		return Download{}, httpx.ErrNotFound
	}
	f, err := s.store.Open(a.ID)
	if err != nil {
		return Download{}, fmt.Errorf("open attachment %s: %w", a.ID, err)
	}
	return Download{File: f, Attachment: Attachment{ID: a.ID, Kind: a.Kind, Name: a.Name,
		ContentType: a.ContentType, Size: a.SizeBytes}}, nil
}

// SweepStaleUploads deletes unsent uploads older than StaleUploadAge. It returns how many
// were removed.
func (s *Service) SweepStaleUploads(ctx context.Context, now time.Time) (int, error) {
	q := sqlc.New(s.pool)
	total := 0
	for {
		ids, err := q.ListStaleUploads(ctx, sqlc.ListStaleUploadsParams{Before: now.Add(-StaleUploadAge), RowLimit: staleSweepBatch})
		if err != nil {
			return total, err
		}
		for _, id := range ids {
			// Row first: once it is gone no message can link the file any more.
			n, err := q.DeleteUnsentAttachment(ctx, id)
			if err != nil {
				return total, err
			}
			if n == 0 { // sent meanwhile
				continue
			}
			if err := s.store.Delete(id); err != nil {
				s.log.Error("delete stale upload", "attachment", id, "err", err)
			}
			total++
		}
		if int32(len(ids)) < staleSweepBatch {
			return total, nil
		}
	}
}

// RunSweeper sweeps stale uploads every interval until ctx ends.
func (s *Service) RunSweeper(ctx context.Context, interval time.Duration) {
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		if n, err := s.SweepStaleUploads(ctx, time.Now()); err != nil && ctx.Err() == nil {
			s.log.Error("sweep stale uploads", "err", err)
		} else if n > 0 {
			s.log.Info("swept stale uploads", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
