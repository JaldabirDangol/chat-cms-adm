package server

import (
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/chat"
	"lqz/api/internal/httpx"
)

// multipartOverhead allows for boundaries and part headers around one MaxUploadBytes file.
const multipartOverhead = 64 << 10

// uploadAttachment: POST /api/attachments, multipart/form-data with one part "file".
func (a *App) uploadAttachment(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, chat.MaxUploadBytes+multipartOverhead)
	mr, err := r.MultipartReader()
	if err != nil {
		a.fail(w, r, httpx.Validation("Send the file as multipart/form-data in a part named file."))
		return
	}
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			a.fail(w, r, httpx.Validation("Send the file as multipart/form-data in a part named file."))
			return
		}
		if err != nil {
			a.fail(w, r, uploadReadError(err))
			return
		}
		if part.FormName() != "file" {
			part.Close()
			continue
		}
		data, err := io.ReadAll(io.LimitReader(part, chat.MaxUploadBytes+1))
		part.Close()
		if err != nil {
			a.fail(w, r, uploadReadError(err))
			return
		}
		att, err := a.Chat.Upload(r.Context(), currentUser(r), part.FileName(), data)
		if err != nil {
			a.fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, map[string]chat.Attachment{"attachment": att})
		return
	}
}

func uploadReadError(err error) error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return chat.ErrUploadTooLarge
	}
	return httpx.BadRequest("The upload could not be read.")
}

// downloadAttachment: GET /api/attachments/{id}. Authorized per request (session cookie);
// images inline, everything else as a download, never interpreted by the browser.
func (a *App) downloadAttachment(w http.ResponseWriter, r *http.Request) {
	d, err := a.Chat.OpenAttachment(r.Context(), currentUser(r), chi.URLParam(r, "id"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	defer d.File.Close()
	h := w.Header()
	h.Set("Content-Type", d.ContentType)
	h.Set("Cache-Control", "private, max-age=300")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	disposition := "attachment"
	if d.Kind == "image" {
		disposition = "inline"
	}
	if cd := mime.FormatMediaType(disposition, map[string]string{"filename": d.Name}); cd != "" {
		h.Set("Content-Disposition", cd)
	} else {
		h.Set("Content-Disposition", disposition)
	}
	if rs, ok := d.File.(io.ReadSeeker); ok {
		http.ServeContent(w, r, "", time.Time{}, rs)
		return
	}
	h.Set("Content-Length", fmt.Sprint(d.Size))
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, d.File)
}
