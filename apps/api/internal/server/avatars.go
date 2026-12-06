package server

import (
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/avatars"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

// Profile pictures (docs/api/profile-v1.md).

// meAvatarUpload: multipart with one part "file".
func (a *App) meAvatarUpload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, avatars.MaxUploadBytes+multipartOverhead)
	bad := httpx.Validation("Send multipart/form-data with a part named file.")
	mr, err := r.MultipartReader()
	if err != nil {
		a.fail(w, r, bad)
		return
	}
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			a.fail(w, r, bad)
			return
		}
		if err != nil {
			a.fail(w, r, avatarReadError(err))
			return
		}
		if part.FormName() != "file" {
			part.Close()
			continue
		}
		data, err := io.ReadAll(io.LimitReader(part, avatars.MaxUploadBytes+1))
		part.Close()
		if err != nil {
			a.fail(w, r, avatarReadError(err))
			return
		}
		u, err := a.Avatars.Set(r.Context(), currentUser(r), data)
		if err != nil {
			a.fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]users.User{"user": u})
		return
	}
}

func avatarReadError(err error) error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return avatars.ErrTooLarge
	}
	return httpx.BadRequest("The upload could not be read.")
}

func (a *App) meAvatarDelete(w http.ResponseWriter, r *http.Request) {
	u, err := a.Avatars.Remove(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]users.User{"user": u})
}

// avatarFile serves a picture. A new upload gets a new id, so the bytes never change.
func (a *App) avatarFile(w http.ResponseWriter, r *http.Request) {
	f, err := a.Avatars.Open(r.Context(), currentUser(r), chi.URLParam(r, "id"))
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
