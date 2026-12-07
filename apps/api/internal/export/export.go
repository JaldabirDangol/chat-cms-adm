// Package export writes the customer list as CSV (docs/api/export-v1.md).
package export

import (
	"context"
	"encoding/csv"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
)

// CustomerColumns is the header row, in the contract's order.
var CustomerColumns = []string{"name", "nickname", "email", "joined", "first_message", "last_message",
	"messages", "from_website", "from_app", "scam_alert", "scam_reason", "team_note", "customer_note",
	"last_reached_chat", "last_reached_email", "email_unsubscribed"}

// Customers writes every customer to w, newest first, times in loc. Returns the row count.
func Customers(ctx context.Context, pool *pgxpool.Pool, w io.Writer, loc *time.Location) (int, error) {
	rows, err := sqlc.New(pool).ListCustomersForExport(ctx)
	if err != nil {
		return 0, err
	}
	cw := NewWriter(w)
	if err := cw.Write(CustomerColumns); err != nil {
		return 0, err
	}
	for _, r := range rows {
		rec := []string{r.Name, str(r.Nickname), r.Email, when(&r.CreatedAt, loc), when(r.FirstMessageAt, loc),
			when(r.LastMessageAt, loc), strconv.Itoa(int(r.Messages)), strconv.Itoa(int(r.FromWebsite)),
			strconv.Itoa(int(r.FromApp)), yes(r.ScamFlaggedAt != nil), str(r.ScamReason), str(r.AgentNote),
			str(r.CustomerNote), when(r.LastReachedChat, loc), when(r.LastReachedEmail, loc), yes(r.EmailUnsubscribed)}
		if err := cw.Write(rec); err != nil {
			return 0, err
		}
	}
	cw.Flush()
	return len(rows), cw.Error()
}

// Writer is a CSV writer for spreadsheets: UTF-8 byte-order mark first, CRLF line ends, and
// cells that a spreadsheet would run as a formula get a leading apostrophe.
type Writer struct {
	w       *csv.Writer
	out     io.Writer
	started bool
}

// NewWriter returns a Writer on w.
func NewWriter(w io.Writer) *Writer {
	cw := csv.NewWriter(w)
	cw.UseCRLF = true
	return &Writer{w: cw, out: w}
}

// Write writes one record.
func (w *Writer) Write(rec []string) error {
	if !w.started {
		w.started = true
		if _, err := io.WriteString(w.out, "\uFEFF"); err != nil {
			return err
		}
	}
	safe := make([]string, len(rec))
	for i, v := range rec {
		safe[i] = Cell(v)
	}
	return w.w.Write(safe)
}

// Flush writes buffered data.
func (w *Writer) Flush() { w.w.Flush() }

// Error reports a write error.
func (w *Writer) Error() error { return w.w.Error() }

// Cell neutralises spreadsheet formulas (CSV injection).
func Cell(v string) string {
	if v != "" && strings.ContainsRune("=+-@\t\r", rune(v[0])) {
		return "'" + v
	}
	return v
}

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func when(t *time.Time, loc *time.Location) string {
	if t == nil {
		return ""
	}
	return t.In(loc).Format("2006-01-02 15:04")
}

func yes(b bool) string {
	if b {
		return "yes"
	}
	return ""
}
