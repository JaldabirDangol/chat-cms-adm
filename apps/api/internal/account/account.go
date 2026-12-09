// Package account deletes a customer's account and everything that belongs to it
// (docs/api/profile-v1.md, "Account deletion"; docs/phases/09-mobile-plan.md §5.6).
package account

import (
	"context"
	"errors"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/storage"
)

// ErrNotCustomer is returned when the user does not exist or is not a customer.
var ErrNotCustomer = errors.New("not a customer account")

// Notifier is told about a deletion after it is committed (the realtime hub).
type Notifier interface {
	// CloseSession disconnects the sockets of a session that no longer exists.
	CloseSession(sessionID string)
	// ConversationDeleted tells agents to drop the conversation from the inbox.
	ConversationDeleted(conversationID string)
}

// Service deletes accounts.
type Service struct {
	pool  *pgxpool.Pool
	store storage.Store
	pub   Notifier
	log   *slog.Logger
}

// NewService creates the service.
func NewService(pool *pgxpool.Pool, store storage.Store, pub Notifier, log *slog.Logger) *Service {
	return &Service{pool: pool, store: store, pub: pub, log: log}
}

// DeleteCustomer deletes customer userID: their conversation (all messages, both sides, and
// attachments), unsent uploads, profile picture, notes, gallery visibility rows, handoff codes,
// sessions and the user row, in one transaction. Files are removed from storage after the
// commit (a failure there is logged; the rows are already gone, so the files are unreachable).
// Then every socket of the user is closed and agents are told the conversation is gone.
func (s *Service) DeleteCustomer(ctx context.Context, userID string) error {
	var (
		sessionIDs []string
		convIDs    []string
		fileIDs    []string
	)
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		u, err := q.LockCustomerForDeletion(ctx, userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotCustomer
		}
		if err != nil {
			return err
		}
		if u.AvatarFileID != nil {
			fileIDs = append(fileIDs, *u.AvatarFileID)
		}
		tags, err := q.ListPayoutTags(ctx, []string{userID})
		if err != nil {
			return err
		}
		for _, t := range tags {
			if t.FileID != nil {
				fileIDs = append(fileIDs, *t.FileID)
			}
		}
		if sessionIDs, err = q.ListUserSessionIDs(ctx, userID); err != nil {
			return err
		}
		attachments, err := q.ListCustomerAttachmentIDs(ctx, userID)
		if err != nil {
			return err
		}
		fileIDs = append(fileIDs, attachments...)
		if convIDs, err = q.DeleteCustomerConversation(ctx, userID); err != nil {
			return err
		}
		if err := q.DeleteUploadsBy(ctx, userID); err != nil {
			return err
		}
		return q.DeleteUser(ctx, userID)
	})
	if err != nil {
		return err
	}
	for _, id := range fileIDs {
		if err := s.store.Delete(id); err != nil {
			s.log.Error("account deletion: file not removed", "file", id, "err", err)
		}
	}
	for _, id := range sessionIDs {
		s.pub.CloseSession(id)
	}
	for _, id := range convIDs {
		s.pub.ConversationDeleted(id)
	}
	s.log.Info("account deleted", "user", userID, "files", len(fileIDs), "sessions", len(sessionIDs))
	return nil
}
