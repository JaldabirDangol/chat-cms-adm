package server

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/gallery"
	"lqz/api/internal/httpx"
)

// Gallery handlers (docs/api/gallery-v1.md).

func (a *App) galleryCategories(w http.ResponseWriter, r *http.Request) {
	cs, err := a.Gallery.Categories(r.Context(), currentUser(r))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]gallery.Category{"categories": cs})
}

type galleryPage struct {
	Photos     []gallery.Photo `json:"photos"`
	NextCursor *string         `json:"nextCursor"`
}

func (a *App) galleryPhotos(w http.ResponseWriter, r *http.Request) {
	limit, err := queryLimit(r)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	q := r.URL.Query()
	photos, next, err := a.Gallery.Photos(r.Context(), currentUser(r), gallery.ListQuery{
		CategoryID: q.Get("category"), Cursor: q.Get("cursor"), Limit: limit})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, galleryPage{Photos: photos, NextCursor: next})
}

// galleryPhotoFile serves a photo to a signed-in user. Its bytes never change, so the
// browser caches it (privately) for a long time.
func (a *App) galleryPhotoFile(w http.ResponseWriter, r *http.Request) {
	f, err := a.Gallery.Open(r.Context(), currentUser(r), chi.URLParam(r, "id"))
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
	if rs, ok := f.Body.(io.ReadSeeker); ok {
		http.ServeContent(w, r, "", time.Time{}, rs)
		return
	}
	h.Set("Content-Length", fmt.Sprint(f.Size))
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, f.Body)
}

func (a *App) galleryCreateCategory(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	c, err := a.Gallery.CreateCategory(r.Context(), in.Name)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]gallery.Category{"category": c})
}

func (a *App) galleryRenameCategory(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	c, err := a.Gallery.RenameCategory(r.Context(), chi.URLParam(r, "id"), in.Name)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]gallery.Category{"category": c})
}

func (a *App) galleryReorder(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IDs []string `json:"ids"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	if err := a.Gallery.ReorderCategories(r.Context(), in.IDs); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) galleryDeleteCategory(w http.ResponseWriter, r *http.Request) {
	if err := a.Gallery.DeleteCategory(r.Context(), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// galleryUpload: multipart with part "category" before part "file".
func (a *App) galleryUpload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, gallery.MaxUploadBytes+multipartOverhead)
	bad := httpx.Validation("Send multipart/form-data with a part named category, then a part named file.")
	mr, err := r.MultipartReader()
	if err != nil {
		a.fail(w, r, bad)
		return
	}
	category := ""
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			a.fail(w, r, bad)
			return
		}
		if err != nil {
			a.fail(w, r, galleryReadError(err))
			return
		}
		switch part.FormName() {
		case "category":
			b, err := io.ReadAll(io.LimitReader(part, 64))
			part.Close()
			if err != nil {
				a.fail(w, r, galleryReadError(err))
				return
			}
			category = string(b)
			continue
		case "file":
		default:
			part.Close()
			continue
		}
		if category == "" {
			part.Close()
			a.fail(w, r, bad)
			return
		}
		data, err := io.ReadAll(io.LimitReader(part, gallery.MaxUploadBytes+1))
		part.Close()
		if err != nil {
			a.fail(w, r, galleryReadError(err))
			return
		}
		p, err := a.Gallery.Upload(r.Context(), currentUser(r), category, data)
		if err != nil {
			a.fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, map[string]gallery.Photo{"photo": p})
		return
	}
}

func galleryReadError(err error) error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return gallery.ErrUploadTooLarge
	}
	return httpx.BadRequest("The upload could not be read.")
}

func (a *App) galleryMovePhoto(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CategoryID string `json:"categoryId"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	p, err := a.Gallery.MovePhoto(r.Context(), chi.URLParam(r, "id"), in.CategoryID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]gallery.Photo{"photo": p})
}

func (a *App) galleryCaptionPhoto(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Caption *string `json:"caption"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	p, err := a.Gallery.SetCaption(r.Context(), chi.URLParam(r, "id"), in.Caption)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]gallery.Photo{"photo": p})
}

func (a *App) galleryLinkPhoto(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Link *gallery.Link `json:"link"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	p, err := a.Gallery.SetLink(r.Context(), chi.URLParam(r, "id"), in.Link)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]gallery.Photo{"photo": p})
}

func (a *App) galleryDeletePhoto(w http.ResponseWriter, r *http.Request) {
	if err := a.Gallery.DeletePhoto(r.Context(), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
