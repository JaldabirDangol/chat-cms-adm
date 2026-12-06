// Package gallery keeps the photos the team publishes on the website, grouped into
// categories the team names (docs/api/gallery-v1.md).
package gallery

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/media"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
)

// Limits.
const (
	MaxUploadBytes   = 10 << 20
	MaxNameRunes     = 40
	MaxCaptionRunes  = 500
	MaxLinkTextRunes = 60
	MaxLinkURLBytes  = 2048
	MaxViewers       = 200
	DefaultLimit     = 30
	MaxLimit         = 100
	uploadLimit      = 120
	uploadLimitEvery = 10 * time.Minute
)

var (
	// ErrUploadTooLarge is returned for photos over MaxUploadBytes.
	ErrUploadTooLarge = httpx.Errorf(http.StatusRequestEntityTooLarge, httpx.CodeValidation,
		"This photo is too large. The limit is 10 MB.")
	errRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
		Message: "Too many uploads. Please wait a few minutes."}
	errDuplicate = httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "A category with this name already exists.")
)

// Category is a gallery category with its number of photos.
type Category struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	PhotoCount int    `json:"photoCount"`
}

// Photo is a published photo.
type Photo struct {
	ID          string  `json:"id"`
	CategoryID  string  `json:"categoryId"`
	URL         string  `json:"url"`
	ContentType string  `json:"contentType"`
	Width       *int32  `json:"width"`
	Height      *int32  `json:"height"`
	Caption     *string `json:"caption"`
	Link        *Link   `json:"link"`
	Audience    string  `json:"audience"`
	// Viewers is filled for agents only: who can see a "selected" photo.
	Viewers   []Viewer  `json:"viewers,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

// Viewer is a customer a selected-only photo is shown to.
type Viewer struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Email     string  `json:"email"`
	AvatarURL *string `json:"avatarUrl"`
}

// Audiences.
const (
	AudienceAll      = "all"
	AudienceSelected = "selected"
)

// viewerFilter is the visibility filter for a user: nil for agents (everything), the
// customer's id otherwise.
func viewerFilter(u users.User) *string {
	if u.IsAgent() {
		return nil
	}
	id := u.ID
	return &id
}

// Link is a photo's optional link: the text customers see and where it goes.
type Link struct {
	Text string `json:"text"`
	URL  string `json:"url"`
}

func photoFromRow(r sqlc.GalleryPhoto) Photo {
	p := Photo{ID: r.ID, CategoryID: r.CategoryID, URL: "/api/gallery/photos/" + r.ID,
		ContentType: r.ContentType, Width: r.Width, Height: r.Height, Caption: r.Caption,
		Audience: r.Audience, CreatedAt: r.CreatedAt.UTC()}
	if r.LinkText != nil && r.LinkUrl != nil {
		p.Link = &Link{Text: *r.LinkText, URL: *r.LinkUrl}
	}
	return p
}

// Service runs gallery reads and changes.
type Service struct {
	pool    *pgxpool.Pool
	store   storage.Store
	log     *slog.Logger
	limiter *auth.Limiter
}

// NewService creates a gallery service storing files in store.
func NewService(pool *pgxpool.Pool, store storage.Store, log *slog.Logger) *Service {
	return &Service{pool: pool, store: store, log: log, limiter: auth.NewLimiter(uploadLimit, uploadLimitEvery)}
}

// Categories returns every category in the team's order, counting the photos viewer can see.
func (s *Service) Categories(ctx context.Context, viewer users.User) ([]Category, error) {
	rows, err := sqlc.New(s.pool).ListGalleryCategories(ctx, viewerFilter(viewer))
	if err != nil {
		return nil, err
	}
	out := make([]Category, 0, len(rows))
	for _, r := range rows {
		out = append(out, Category{ID: r.ID, Name: r.Name, PhotoCount: int(r.PhotoCount)})
	}
	return out, nil
}

func (s *Service) category(ctx context.Context, q *sqlc.Queries, id string) (Category, error) {
	if !httpx.IsUUID(id) {
		return Category{}, httpx.ErrNotFound
	}
	r, err := q.GetGalleryCategory(ctx, sqlc.GetGalleryCategoryParams{ID: strings.ToLower(id)})
	if errors.Is(err, pgx.ErrNoRows) {
		return Category{}, httpx.ErrNotFound
	}
	if err != nil {
		return Category{}, err
	}
	return Category{ID: r.ID, Name: r.Name, PhotoCount: int(r.PhotoCount)}, nil
}

// CleanName trims and collapses whitespace and checks the length (1–MaxNameRunes).
func CleanName(name string) (string, error) {
	if !utf8.ValidString(name) {
		return "", httpx.Validation("name must be text.")
	}
	name = strings.Join(strings.FieldsFunc(name, unicode.IsSpace), " ")
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", httpx.Validation("name must be text.")
		}
	}
	if n := utf8.RuneCountInString(name); n < 1 || n > MaxNameRunes {
		return "", httpx.Validation("name must be 1 to %d characters.", MaxNameRunes)
	}
	return name, nil
}

func isUnique(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// CreateCategory adds a category at the end.
func (s *Service) CreateCategory(ctx context.Context, name string) (Category, error) {
	name, err := CleanName(name)
	if err != nil {
		return Category{}, err
	}
	q := sqlc.New(s.pool)
	id, err := q.InsertGalleryCategory(ctx, name)
	if isUnique(err) {
		return Category{}, errDuplicate
	}
	if err != nil {
		return Category{}, err
	}
	return s.category(ctx, q, id)
}

// RenameCategory changes a category's name.
func (s *Service) RenameCategory(ctx context.Context, id, name string) (Category, error) {
	name, err := CleanName(name)
	if err != nil {
		return Category{}, err
	}
	q := sqlc.New(s.pool)
	c, err := s.category(ctx, q, id)
	if err != nil {
		return Category{}, err
	}
	if _, err := q.RenameGalleryCategory(ctx, sqlc.RenameGalleryCategoryParams{Name: name, ID: c.ID}); isUnique(err) {
		return Category{}, errDuplicate
	} else if err != nil {
		return Category{}, err
	}
	return s.category(ctx, q, c.ID)
}

// ReorderCategories sets the order; ids must list every category exactly once.
func (s *Service) ReorderCategories(ctx context.Context, ids []string) error {
	bad := httpx.Validation("ids must list every category exactly once.")
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		existing, err := q.ListGalleryCategoryIDs(ctx) // locks the rows
		if err != nil {
			return err
		}
		if len(ids) != len(existing) {
			return bad
		}
		known := make(map[string]bool, len(existing))
		for _, id := range existing {
			known[id] = true
		}
		seen := make(map[string]bool, len(ids))
		for _, id := range ids {
			id = strings.ToLower(id)
			if !known[id] || seen[id] {
				return bad
			}
			seen[id] = true
		}
		for i, id := range ids {
			if _, err := q.SetGalleryCategoryPosition(ctx, sqlc.SetGalleryCategoryPositionParams{
				Position: int32(i), ID: strings.ToLower(id)}); err != nil {
				return err
			}
		}
		return nil
	})
}

// DeleteCategory removes a category and all its photos (rows first, then files).
func (s *Service) DeleteCategory(ctx context.Context, id string) error {
	if !httpx.IsUUID(id) {
		return httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	var photos []string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		ids, err := q.GalleryCategoryPhotoIDs(ctx, id)
		if err != nil {
			return err
		}
		n, err := q.DeleteGalleryCategory(ctx, id)
		if err != nil {
			return err
		}
		if n == 0 {
			return httpx.ErrNotFound
		}
		photos = ids
		return nil
	})
	if err != nil {
		return err
	}
	for _, p := range photos {
		s.deleteFile(p)
	}
	return nil
}

func (s *Service) deleteFile(id string) {
	if err := s.store.Delete(id); err != nil {
		s.log.Error("delete gallery file", "photo", id, "err", err)
	}
}

// Upload stores one photo in a category. data must already be limited by the caller.
func (s *Service) Upload(ctx context.Context, uploader users.User, categoryID string, data []byte) (Photo, error) {
	if ok, _ := s.limiter.Allow(uploader.ID); !ok {
		return Photo{}, errRateLimited
	}
	if len(data) > MaxUploadBytes {
		return Photo{}, ErrUploadTooLarge
	}
	notImage := httpx.Validation("Only photos can be added: JPEG, PNG, GIF or WebP.")
	if len(data) == 0 {
		return Photo{}, notImage
	}
	f, err := media.Inspect(data)
	if errors.Is(err, media.ErrNotAllowed) || (err == nil && f.Kind != media.KindImage) {
		return Photo{}, notImage
	}
	if err != nil {
		return Photo{}, httpx.Validation("This photo could not be read.")
	}
	c, err := s.category(ctx, sqlc.New(s.pool), categoryID)
	if err != nil {
		return Photo{}, err
	}
	var row sqlc.GalleryPhoto
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		r, err := sqlc.New(tx).InsertGalleryPhoto(ctx, sqlc.InsertGalleryPhotoParams{
			CategoryID: c.ID, ContentType: f.ContentType, SizeBytes: int64(len(f.Data)),
			Width: f.Width, Height: f.Height, UploadedBy: uploader.ID})
		if err != nil {
			return err
		}
		row = r
		if err := s.store.Put(r.ID, f.Data); err != nil {
			return fmt.Errorf("store gallery photo: %w", err)
		}
		return nil
	})
	if err != nil {
		if row.ID != "" {
			_ = s.store.Delete(row.ID)
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" { // category deleted meanwhile
			return Photo{}, httpx.ErrNotFound
		}
		return Photo{}, err
	}
	return photoFromRow(row), nil
}

// ListQuery selects one page of photos.
type ListQuery struct {
	CategoryID string // optional
	Cursor     string
	Limit      int
}

// Photos returns one page of the photos viewer can see, newest first, and the next cursor
// (nil on the last page). Agents also get each selected-only photo's viewers.
func (s *Service) Photos(ctx context.Context, viewer users.User, in ListQuery) ([]Photo, *string, error) {
	if in.Limit == 0 {
		in.Limit = DefaultLimit
	}
	if in.Limit < 1 || in.Limit > MaxLimit {
		return nil, nil, httpx.Validation("limit must be between 1 and %d.", MaxLimit)
	}
	q := sqlc.New(s.pool)
	p := sqlc.ListGalleryPhotosParams{RowLimit: int32(in.Limit + 1), ViewerID: viewerFilter(viewer)}
	if in.CategoryID != "" {
		c, err := s.category(ctx, q, in.CategoryID)
		if err != nil {
			return nil, nil, err
		}
		p.CategoryID = &c.ID
	}
	if in.Cursor != "" {
		at, id, ok := decodeCursor(in.Cursor)
		if !ok {
			return nil, nil, httpx.Validation("cursor is invalid.")
		}
		p.CursorAt, p.CursorID = &at, &id
	}
	rows, err := q.ListGalleryPhotos(ctx, p)
	if err != nil {
		return nil, nil, err
	}
	var next *string
	if len(rows) > in.Limit {
		rows = rows[:in.Limit]
		last := rows[len(rows)-1]
		c := encodeCursor(last.CreatedAt, last.ID)
		next = &c
	}
	out := make([]Photo, 0, len(rows))
	for _, r := range rows {
		out = append(out, photoFromRow(r))
	}
	if viewer.IsAgent() {
		if err := s.withViewers(ctx, q, out); err != nil {
			return nil, nil, err
		}
	}
	return out, next, nil
}

// withViewers fills Viewers on the selected-only photos in ps.
func (s *Service) withViewers(ctx context.Context, q *sqlc.Queries, ps []Photo) error {
	var ids []string
	for _, p := range ps {
		if p.Audience == AudienceSelected {
			ids = append(ids, p.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.ListGalleryPhotoViewers(ctx, ids)
	if err != nil {
		return err
	}
	byPhoto := make(map[string][]Viewer, len(ids))
	for _, r := range rows {
		byPhoto[r.PhotoID] = append(byPhoto[r.PhotoID], Viewer{ID: r.ID, Name: r.Name, Email: r.Email, AvatarURL: r.AvatarUrl})
	}
	for i := range ps {
		if ps[i].Audience == AudienceSelected {
			ps[i].Viewers = byPhoto[ps[i].ID]
			if ps[i].Viewers == nil {
				ps[i].Viewers = []Viewer{}
			}
		}
	}
	return nil
}

// agentPhoto returns a photo as agents see it (with viewers).
func (s *Service) agentPhoto(ctx context.Context, q *sqlc.Queries, r sqlc.GalleryPhoto) (Photo, error) {
	ps := []Photo{photoFromRow(r)}
	if err := s.withViewers(ctx, q, ps); err != nil {
		return Photo{}, err
	}
	return ps[0], nil
}

// SetAudience makes a photo visible to all customers, or only to the listed customers
// (1–MaxViewers, each an existing customer). The list replaces the previous one.
func (s *Service) SetAudience(ctx context.Context, id, audience string, customerIDs []string) (Photo, error) {
	if !httpx.IsUUID(id) {
		return Photo{}, httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	switch audience {
	case AudienceAll:
		if len(customerIDs) > 0 {
			return Photo{}, httpx.Validation("customerIds is only allowed with audience \"selected\".")
		}
	case AudienceSelected:
		if len(customerIDs) < 1 || len(customerIDs) > MaxViewers {
			return Photo{}, httpx.Validation("choose 1 to %d customers.", MaxViewers)
		}
	default:
		return Photo{}, httpx.Validation("audience must be \"all\" or \"selected\".")
	}
	ids := make([]string, 0, len(customerIDs))
	seen := make(map[string]bool, len(customerIDs))
	for _, c := range customerIDs {
		c = strings.ToLower(c)
		if !httpx.IsUUID(c) || seen[c] {
			return Photo{}, httpx.Validation("customerIds must list different customers.")
		}
		seen[c] = true
		ids = append(ids, c)
	}
	var out Photo
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if len(ids) > 0 {
			n, err := q.CountCustomers(ctx, ids)
			if err != nil {
				return err
			}
			if int(n) != len(ids) {
				return httpx.Validation("customerIds must all be customers.")
			}
		}
		r, err := q.SetGalleryPhotoAudience(ctx, sqlc.SetGalleryPhotoAudienceParams{Audience: audience, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := q.ClearGalleryPhotoViewers(ctx, id); err != nil {
			return err
		}
		if len(ids) > 0 {
			if err := q.AddGalleryPhotoViewers(ctx, sqlc.AddGalleryPhotoViewersParams{PhotoID: id, CustomerIds: ids}); err != nil {
				return err
			}
		}
		out, err = s.agentPhoto(ctx, q, r)
		return err
	})
	return out, err
}

// MovePhoto puts a photo in another category.
func (s *Service) MovePhoto(ctx context.Context, id, categoryID string) (Photo, error) {
	if !httpx.IsUUID(id) {
		return Photo{}, httpx.ErrNotFound
	}
	q := sqlc.New(s.pool)
	c, err := s.category(ctx, q, categoryID)
	if err != nil {
		return Photo{}, err
	}
	r, err := q.MoveGalleryPhoto(ctx, sqlc.MoveGalleryPhotoParams{CategoryID: c.ID, ID: strings.ToLower(id)})
	if errors.Is(err, pgx.ErrNoRows) {
		return Photo{}, httpx.ErrNotFound
	}
	if err != nil {
		return Photo{}, err
	}
	return s.agentPhoto(ctx, sqlc.New(s.pool), r)
}

// CleanCaption trims a caption and checks it is plain text of at most MaxCaptionRunes;
// blank → nil (no caption). Line breaks and tabs are kept; other control characters are not.
func CleanCaption(c *string) (*string, error) {
	if c == nil {
		return nil, nil
	}
	t := strings.TrimSpace(strings.ReplaceAll(*c, "\r\n", "\n"))
	if !utf8.ValidString(t) {
		return nil, httpx.Validation("caption must be text.")
	}
	for _, r := range t {
		if unicode.IsControl(r) && r != '\n' && r != '\t' {
			return nil, httpx.Validation("caption must be text.")
		}
	}
	if utf8.RuneCountInString(t) > MaxCaptionRunes {
		return nil, httpx.Validation("caption can be up to %d characters.", MaxCaptionRunes)
	}
	if t == "" {
		return nil, nil
	}
	return &t, nil
}

// SetCaption sets or removes a photo's text.
func (s *Service) SetCaption(ctx context.Context, id string, caption *string) (Photo, error) {
	if !httpx.IsUUID(id) {
		return Photo{}, httpx.ErrNotFound
	}
	clean, err := CleanCaption(caption)
	if err != nil {
		return Photo{}, err
	}
	r, err := sqlc.New(s.pool).SetGalleryPhotoCaption(ctx, sqlc.SetGalleryPhotoCaptionParams{
		Caption: clean, ID: strings.ToLower(id)})
	if errors.Is(err, pgx.ErrNoRows) {
		return Photo{}, httpx.ErrNotFound
	}
	if err != nil {
		return Photo{}, err
	}
	return s.agentPhoto(ctx, sqlc.New(s.pool), r)
}

// CleanLink trims a link and checks it: text is one line of 1–MaxLinkTextRunes characters,
// url an absolute http(s) address without credentials. nil stays nil (no link).
func CleanLink(l *Link) (*Link, error) {
	if l == nil {
		return nil, nil
	}
	text := strings.TrimSpace(l.Text)
	if text == "" {
		return nil, httpx.Validation("link text is required.")
	}
	if !utf8.ValidString(text) {
		return nil, httpx.Validation("link text must be text.")
	}
	for _, r := range text {
		if unicode.IsControl(r) {
			return nil, httpx.Validation("link text must be one line of text.")
		}
	}
	if utf8.RuneCountInString(text) > MaxLinkTextRunes {
		return nil, httpx.Validation("link text can be up to %d characters.", MaxLinkTextRunes)
	}
	raw := strings.TrimSpace(l.URL)
	if len(raw) > MaxLinkURLBytes {
		return nil, httpx.Validation("link address can be up to %d characters.", MaxLinkURLBytes)
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil ||
		strings.ContainsAny(raw, " \t\r\n") {
		return nil, httpx.Validation("link address must be a full web address starting with https://.")
	}
	return &Link{Text: text, URL: raw}, nil
}

// SetLink sets or removes (nil) a photo's link.
func (s *Service) SetLink(ctx context.Context, id string, link *Link) (Photo, error) {
	if !httpx.IsUUID(id) {
		return Photo{}, httpx.ErrNotFound
	}
	clean, err := CleanLink(link)
	if err != nil {
		return Photo{}, err
	}
	params := sqlc.SetGalleryPhotoLinkParams{ID: strings.ToLower(id)}
	if clean != nil {
		params.LinkText, params.LinkUrl = &clean.Text, &clean.URL
	}
	r, err := sqlc.New(s.pool).SetGalleryPhotoLink(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return Photo{}, httpx.ErrNotFound
	}
	if err != nil {
		return Photo{}, err
	}
	return s.agentPhoto(ctx, sqlc.New(s.pool), r)
}

// DeletePhoto removes a photo and its file.
func (s *Service) DeletePhoto(ctx context.Context, id string) error {
	if !httpx.IsUUID(id) {
		return httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	n, err := sqlc.New(s.pool).DeleteGalleryPhoto(ctx, id)
	if err != nil {
		return err
	}
	if n == 0 {
		return httpx.ErrNotFound
	}
	s.deleteFile(id)
	return nil
}

// File is a photo ready to serve.
type File struct {
	ContentType string
	Size        int64
	Body        io.ReadCloser
}

// Open returns a photo's bytes; 404 if unknown or not visible to viewer.
func (s *Service) Open(ctx context.Context, viewer users.User, id string) (File, error) {
	if !httpx.IsUUID(id) {
		return File{}, httpx.ErrNotFound
	}
	r, err := sqlc.New(s.pool).GetGalleryPhoto(ctx, sqlc.GetGalleryPhotoParams{
		ID: strings.ToLower(id), ViewerID: viewerFilter(viewer)})
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, httpx.ErrNotFound
	}
	if err != nil {
		return File{}, err
	}
	f, err := s.store.Open(r.ID)
	if err != nil {
		return File{}, fmt.Errorf("open gallery photo %s: %w", r.ID, err)
	}
	return File{ContentType: r.ContentType, Size: r.SizeBytes, Body: f}, nil
}

// Cursors are base64url("<unix microseconds>:<photo id>").
func encodeCursor(at time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(at.UnixMicro(), 10) + ":" + id))
}

func decodeCursor(c string) (time.Time, string, bool) {
	b, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return time.Time{}, "", false
	}
	ts, id, ok := strings.Cut(string(b), ":")
	if !ok || !httpx.IsUUID(id) {
		return time.Time{}, "", false
	}
	us, err := strconv.ParseInt(ts, 10, 64)
	if err != nil {
		return time.Time{}, "", false
	}
	return time.UnixMicro(us).UTC(), strings.ToLower(id), true
}
