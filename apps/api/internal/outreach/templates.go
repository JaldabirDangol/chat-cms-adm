package outreach

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"lqz/api/internal/chat"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

// Template is the contract type MessageTemplate.
type Template struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Subject   *string   `json:"subject"`
	Body      string    `json:"body"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// TemplateInput is the body of the create and update endpoints.
type TemplateInput struct {
	Title   string  `json:"title"`
	Subject *string `json:"subject"`
	Body    string  `json:"body"`
}

func (in TemplateInput) validate() (TemplateInput, error) {
	in.Title = strings.TrimSpace(in.Title)
	n := utf8.RuneCountInString(in.Title)
	if n == 0 || n > maxTitleRunes || !utf8.ValidString(in.Title) || strings.ContainsFunc(in.Title, unicode.IsControl) {
		return in, httpx.Validation("Title must be 1 to %d characters on one line.", maxTitleRunes)
	}
	if in.Subject != nil {
		sub, err := validateSubject(*in.Subject, false)
		if err != nil {
			return in, err
		}
		if sub == "" {
			in.Subject = nil
		} else {
			in.Subject = &sub
		}
	}
	body, err := chat.ValidateBody(in.Body, false)
	if err != nil {
		return in, err
	}
	in.Body = body
	return in, nil
}

// Templates lists the saved texts by title.
func (s *Service) Templates(ctx context.Context) ([]Template, error) {
	rows, err := sqlc.New(s.pool).ListMessageTemplates(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Template, 0, len(rows))
	for _, r := range rows {
		out = append(out, Template{ID: r.ID, Title: r.Title, Subject: r.Subject, Body: r.Body, UpdatedAt: r.UpdatedAt.UTC()})
	}
	return out, nil
}

// CreateTemplate saves a new text.
func (s *Service) CreateTemplate(ctx context.Context, in TemplateInput) (Template, error) {
	in, err := in.validate()
	if err != nil {
		return Template{}, err
	}
	var out Template
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		// Serialize creates so the cap holds under concurrent requests.
		if _, err := tx.Exec(ctx, "LOCK TABLE message_templates IN SHARE ROW EXCLUSIVE MODE"); err != nil {
			return err
		}
		n, err := q.CountMessageTemplates(ctx)
		if err != nil {
			return err
		}
		if int(n) >= MaxTemplates {
			return httpx.Validation("At most %d saved messages. Delete one first.", MaxTemplates)
		}
		r, err := q.InsertMessageTemplate(ctx, sqlc.InsertMessageTemplateParams{Title: in.Title, Subject: in.Subject, Body: in.Body})
		if err != nil {
			return err
		}
		out = Template{ID: r.ID, Title: r.Title, Subject: r.Subject, Body: r.Body, UpdatedAt: r.UpdatedAt.UTC()}
		return nil
	})
	return out, err
}

// UpdateTemplate replaces a text.
func (s *Service) UpdateTemplate(ctx context.Context, id string, in TemplateInput) (Template, error) {
	if !httpx.IsUUID(id) {
		return Template{}, httpx.ErrNotFound
	}
	in, err := in.validate()
	if err != nil {
		return Template{}, err
	}
	r, err := sqlc.New(s.pool).UpdateMessageTemplate(ctx, sqlc.UpdateMessageTemplateParams{
		ID: strings.ToLower(id), Title: in.Title, Subject: in.Subject, Body: in.Body})
	if errors.Is(err, pgx.ErrNoRows) {
		return Template{}, httpx.ErrNotFound
	}
	if err != nil {
		return Template{}, err
	}
	return Template{ID: r.ID, Title: r.Title, Subject: r.Subject, Body: r.Body, UpdatedAt: r.UpdatedAt.UTC()}, nil
}

// DeleteTemplate removes a text.
func (s *Service) DeleteTemplate(ctx context.Context, id string) error {
	if !httpx.IsUUID(id) {
		return httpx.ErrNotFound
	}
	n, err := sqlc.New(s.pool).DeleteMessageTemplate(ctx, strings.ToLower(id))
	if err != nil {
		return err
	}
	if n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}
