package server

import (
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/cashout"
	"lqz/api/internal/chat"
	"lqz/api/internal/httpx"
)

// Payout tag and cashout handlers (docs/api/cashout-v1.md).

func (a *App) meListPayoutTags(w http.ResponseWriter, r *http.Request) {
	t, err := a.Cashout.Tags(r.Context(), currentUser(r).ID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string][]cashout.PayoutTag{"payoutTags": t})
}

// readTagForm reads multipart "name", optional "file", optional "removeImage".
func (a *App) readTagForm(w http.ResponseWriter, r *http.Request) (cashout.TagInput, bool) {
	var in cashout.TagInput
	r.Body = http.MaxBytesReader(w, r.Body, cashout.MaxUploadBytes+multipartOverhead)
	mr, err := r.MultipartReader()
	if err != nil {
		a.fail(w, r, httpx.Validation("Send multipart/form-data with a name and an optional file."))
		return in, false
	}
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			return in, true
		}
		if err != nil {
			a.fail(w, r, payoutReadError(err))
			return in, false
		}
		name := part.FormName()
		limit := int64(1024)
		if name == "file" {
			limit = cashout.MaxUploadBytes + 1
		}
		b, err := io.ReadAll(io.LimitReader(part, limit))
		part.Close()
		if err != nil {
			a.fail(w, r, payoutReadError(err))
			return in, false
		}
		switch name {
		case "name":
			in.Name = string(b)
		case "removeImage":
			in.RemoveImage = strings.TrimSpace(string(b)) == "true"
		case "file":
			in.Image = b
		}
	}
}

func (a *App) meAddPayoutTag(w http.ResponseWriter, r *http.Request) {
	in, ok := a.readTagForm(w, r)
	if !ok {
		return
	}
	t, err := a.Cashout.AddTag(r.Context(), currentUser(r), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]cashout.PayoutTag{"payoutTag": t})
}

func (a *App) meUpdatePayoutTag(w http.ResponseWriter, r *http.Request) {
	in, ok := a.readTagForm(w, r)
	if !ok {
		return
	}
	t, err := a.Cashout.UpdateTag(r.Context(), currentUser(r), chi.URLParam(r, "id"), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]cashout.PayoutTag{"payoutTag": t})
}

func payoutReadError(err error) error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return cashout.ErrTooLarge
	}
	return httpx.BadRequest("The upload could not be read.")
}

func (a *App) meDeletePayoutTag(w http.ResponseWriter, r *http.Request) {
	if err := a.Cashout.DeleteTag(r.Context(), currentUser(r), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) payoutTagFile(w http.ResponseWriter, r *http.Request) {
	f, err := a.Cashout.Open(r.Context(), currentUser(r), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	defer f.Body.Close()
	h := w.Header()
	h.Set("Content-Type", f.ContentType)
	h.Set("Cache-Control", "private, max-age=31536000, immutable")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Content-Disposition", "inline")
	_, _ = io.Copy(w, f.Body)
}

func (a *App) agentCashouts(w http.ResponseWriter, r *http.Request) {
	list, pending, err := a.Cashout.List(r.Context(), r.URL.Query().Get("status"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"cashouts": list, "pendingCount": pending})
}

func (a *App) agentCreateCashout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CustomerID  string `json:"customerId"`
		AmountCents int64  `json:"amountCents"`
		Note        string `json:"note"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	c, err := a.Cashout.Create(r.Context(), currentUser(r), in.CustomerID, in.AmountCents, in.Note)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]cashout.Cashout{"cashout": c})
}

func (a *App) agentClearCashout(w http.ResponseWriter, r *http.Request) {
	c, err := a.Cashout.Clear(r.Context(), currentUser(r), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]cashout.Cashout{"cashout": c})
}

// customerWithPayout is CustomerProfile plus the payout tag and the pending cashout.
type customerWithPayout struct {
	chat.CustomerProfile
	PayoutTags []cashout.PayoutTag `json:"payoutTags"`
	Cashout    *cashout.Cashout    `json:"cashout"`
}
