package server

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"

	"lqz/api/internal/gallery"
)

// Tests for docs/api/gallery-v1.md.

func (c *client) galleryUpload(category string, data []byte) (int, gallery.Photo, string) {
	c.e.t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	if category != "" {
		_ = mw.WriteField("category", category)
	}
	fw, _ := mw.CreateFormFile("file", "photo.png")
	fw.Write(data)
	mw.Close()
	req, _ := http.NewRequest("POST", c.e.srv.URL+"/api/agent/gallery/photos", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", testAdminOrigin)
	resp, err := c.hc.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out struct {
		Photo gallery.Photo
		Error struct{ Code string }
	}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out.Photo, out.Error.Code
}

func (c *client) category(name string) gallery.Category {
	c.e.t.Helper()
	var out struct{ Category gallery.Category }
	if st := c.call("POST", "/api/agent/gallery/categories", map[string]string{"name": name}, &out); st != 201 {
		c.e.t.Fatalf("create category %q: %d", name, st)
	}
	return out.Category
}

type galleryList struct {
	Categories []gallery.Category
}

func names3(cs []gallery.Category) string {
	var s []string
	for _, c := range cs {
		s = append(s, c.Name)
	}
	return strings.Join(s, ",")
}

func TestGalleryCategories(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	anon := e.anon()
	reader := e.login("reader@example.com", "Reader")

	// Reading needs a session.
	for _, p := range []string{"/api/gallery", "/api/gallery/photos"} {
		if st, code := anon.errCode("GET", p, nil); st != 401 || code != "unauthorized" {
			t.Errorf("anonymous GET %s: %d %s", p, st, code)
		}
	}

	var list galleryList
	if st := reader.call("GET", "/api/gallery", nil, &list); st != 200 || list.Categories == nil || len(list.Categories) != 0 {
		t.Fatalf("empty gallery: %d %+v", st, list)
	}
	ca := agent.category("  CA  ")
	chi := agent.category("CHI")
	pp := agent.category("PP")
	if ca.Name != "CA" || ca.PhotoCount != 0 {
		t.Fatalf("trimmed name: %+v", ca)
	}
	reader.call("GET", "/api/gallery", nil, &list)
	if names3(list.Categories) != "CA,CHI,PP" {
		t.Fatalf("order: %s", names3(list.Categories))
	}

	// Duplicates (case-insensitive) and bad names.
	if st, code := agent.errCode("POST", "/api/agent/gallery/categories", map[string]string{"name": "ca"}); st != 409 || code != "conflict" {
		t.Errorf("duplicate: %d %s", st, code)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("x", 41), "a\x00b"} {
		if st, code := agent.errCode("POST", "/api/agent/gallery/categories", map[string]string{"name": bad}); st != 422 || code != "validation" {
			t.Errorf("name %q: %d %s", bad, st, code)
		}
	}

	// Rename (to its own name in another case is allowed; to another's is a conflict).
	var out struct{ Category gallery.Category }
	if st := agent.call("POST", "/api/agent/gallery/categories/"+chi.ID, map[string]string{"name": "Chi Photos"}, &out); st != 200 || out.Category.Name != "Chi Photos" {
		t.Fatalf("rename: %d %+v", st, out)
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/categories/"+chi.ID, map[string]string{"name": "pp"}); st != 409 {
		t.Errorf("rename to existing: %d", st)
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/categories/00000000-0000-4000-8000-000000000000", map[string]string{"name": "x"}); st != 404 {
		t.Errorf("rename unknown: %d", st)
	}

	// Reorder: every id exactly once.
	if st := agent.call("POST", "/api/agent/gallery/categories/order", map[string][]string{"ids": {pp.ID, ca.ID, chi.ID}}, nil); st != 204 {
		t.Fatalf("reorder: %d", st)
	}
	reader.call("GET", "/api/gallery", nil, &list)
	if names3(list.Categories) != "PP,CA,Chi Photos" {
		t.Fatalf("after reorder: %s", names3(list.Categories))
	}
	for _, ids := range [][]string{{pp.ID, ca.ID}, {pp.ID, ca.ID, ca.ID}, {pp.ID, ca.ID, "00000000-0000-4000-8000-000000000000"}} {
		if st, code := agent.errCode("POST", "/api/agent/gallery/categories/order", map[string][]string{"ids": ids}); st != 422 || code != "validation" {
			t.Errorf("reorder %v: %d %s", ids, st, code)
		}
	}

	// A new category goes last.
	agent.category("New")
	reader.call("GET", "/api/gallery", nil, &list)
	if names3(list.Categories) != "PP,CA,Chi Photos,New" {
		t.Fatalf("new goes last: %s", names3(list.Categories))
	}

	// Customers and anonymous visitors cannot change anything.
	if st, _ := reader.errCode("POST", "/api/agent/gallery/categories", map[string]string{"name": "Nope"}); st != 403 {
		t.Errorf("customer create: %d", st)
	}
	if st, _ := anon.errCode("POST", "/api/agent/gallery/categories/"+ca.ID+"/delete", nil); st != 401 && st != 403 {
		t.Errorf("anonymous delete: %d", st)
	}
}

func TestGalleryPhotos(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	anon := e.anon()
	viewer := e.login("viewer@example.com", "Viewer")
	ca := agent.category("CA")
	pp := agent.category("PP")
	png := pngFile(t)

	// Upload three to CA, one to PP.
	var ids []string
	for range 3 {
		st, p, code := agent.galleryUpload(ca.ID, png)
		if st != 201 || p.CategoryID != ca.ID || p.URL != "/api/gallery/photos/"+p.ID || p.ContentType != "image/png" || p.Width == nil {
			t.Fatalf("upload: %d %s %+v", st, code, p)
		}
		ids = append(ids, p.ID)
	}
	if st, _, _ := agent.galleryUpload(pp.ID, png); st != 201 {
		t.Fatalf("upload pp: %d", st)
	}

	// Invalid uploads.
	if st, _, code := agent.galleryUpload(ca.ID, []byte("%PDF-1.4 not a photo")); st != 422 || code != "validation" {
		t.Errorf("pdf: %d %s", st, code)
	}
	if st, _, code := agent.galleryUpload("", png); st != 422 || code != "validation" {
		t.Errorf("no category: %d %s", st, code)
	}
	if st, _, _ := agent.galleryUpload("00000000-0000-4000-8000-000000000000", png); st != 404 {
		t.Errorf("unknown category: %d", st)
	}
	big := append(append([]byte{}, png...), make([]byte, gallery.MaxUploadBytes)...)
	if st, _, _ := agent.galleryUpload(ca.ID, big); st != 413 {
		t.Errorf("too large: %d", st)
	}
	cust := e.login("cust@example.com", "Cust")
	if st, _, _ := cust.galleryUpload(ca.ID, png); st != 403 {
		t.Errorf("customer upload: %d", st)
	}

	// Public listing: counts, newest first, paging, category filter.
	var list galleryList
	viewer.call("GET", "/api/gallery", nil, &list)
	if list.Categories[0].PhotoCount != 3 || list.Categories[1].PhotoCount != 1 {
		t.Fatalf("counts: %+v", list.Categories)
	}
	var page galleryPage
	if st := viewer.call("GET", "/api/gallery/photos?category="+ca.ID+"&limit=2", nil, &page); st != 200 || len(page.Photos) != 2 || page.NextCursor == nil {
		t.Fatalf("page 1: %d %+v", st, page)
	}
	if page.Photos[0].ID != ids[2] || page.Photos[1].ID != ids[1] {
		t.Fatalf("newest first: %v vs %v", page.Photos, ids)
	}
	var page2 galleryPage
	viewer.call("GET", "/api/gallery/photos?category="+ca.ID+"&limit=2&cursor="+*page.NextCursor, nil, &page2)
	if len(page2.Photos) != 1 || page2.Photos[0].ID != ids[0] || page2.NextCursor != nil {
		t.Fatalf("page 2: %+v", page2)
	}
	viewer.call("GET", "/api/gallery/photos", nil, &page)
	if len(page.Photos) != 4 {
		t.Fatalf("all photos: %d", len(page.Photos))
	}
	for _, bad := range []string{"?category=nope", "?category=00000000-0000-4000-8000-000000000000"} {
		if st, _ := viewer.errCode("GET", "/api/gallery/photos"+bad, nil); st != 404 {
			t.Errorf("%s: %d", bad, st)
		}
	}
	if st, code := viewer.errCode("GET", "/api/gallery/photos?cursor=zzz", nil); st != 422 || code != "validation" {
		t.Errorf("bad cursor: %d %s", st, code)
	}

	// The file needs a session; it is cached privately.
	if st, _ := anon.errCode("GET", "/api/gallery/photos/"+ids[0], nil); st != 401 {
		t.Errorf("anonymous file: %d", st)
	}
	resp, body := viewer.request("GET", "/api/gallery/photos/"+ids[0], nil, nil)
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "image/png" ||
		resp.Header.Get("Cache-Control") != "private, max-age=31536000, immutable" || !bytes.HasPrefix(body, []byte("\x89PNG")) {
		t.Fatalf("file: %d %v", resp.StatusCode, resp.Header)
	}

	// Move and delete.
	var moved struct{ Photo gallery.Photo }
	if st := agent.call("POST", "/api/agent/gallery/photos/"+ids[0]+"/move", map[string]string{"categoryId": pp.ID}, &moved); st != 200 || moved.Photo.CategoryID != pp.ID {
		t.Fatalf("move: %d %+v", st, moved)
	}
	if st := agent.call("POST", "/api/agent/gallery/photos/"+ids[1]+"/delete", nil, nil); st != 204 {
		t.Fatalf("delete: %d", st)
	}
	if st, _ := viewer.errCode("GET", "/api/gallery/photos/"+ids[1], nil); st != 404 {
		t.Errorf("deleted file still served: %d", st)
	}
	if _, err := e.app.Store.Open(ids[1]); err == nil {
		t.Errorf("deleted file still stored")
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/photos/"+ids[1]+"/delete", nil); st != 404 {
		t.Errorf("delete twice: %d", st)
	}

	// Deleting a category deletes its photos and their files.
	if st := agent.call("POST", "/api/agent/gallery/categories/"+pp.ID+"/delete", nil, nil); st != 204 {
		t.Fatalf("delete category: %d", st)
	}
	if f, err := e.app.Store.Open(ids[0]); err == nil {
		f.Close()
		t.Errorf("moved photo's file survived category delete")
	}
	viewer.call("GET", "/api/gallery", nil, &list)
	if len(list.Categories) != 1 || list.Categories[0].PhotoCount != 1 {
		t.Fatalf("after category delete: %+v", list.Categories)
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/categories/"+pp.ID+"/delete", nil); st != 404 {
		t.Errorf("delete category twice: %d", st)
	}
}

func TestGalleryCaption(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	viewer := e.login("viewer@example.com", "Viewer")
	ca := agent.category("CA")
	st, p, _ := agent.galleryUpload(ca.ID, pngFile(t))
	if st != 201 || p.Caption != nil {
		t.Fatalf("upload: %d %+v", st, p)
	}
	path := "/api/agent/gallery/photos/" + p.ID + "/caption"
	var out struct{ Photo gallery.Photo }
	if st := agent.call("POST", path, map[string]any{"caption": "  Diamond top-up\r\nDelivered in 5 min  "}, &out); st != 200 ||
		out.Photo.Caption == nil || *out.Photo.Caption != "Diamond top-up\nDelivered in 5 min" {
		t.Fatalf("set: %d %+v", st, out.Photo)
	}
	var page galleryPage
	viewer.call("GET", "/api/gallery/photos", nil, &page)
	if len(page.Photos) != 1 || page.Photos[0].Caption == nil || *page.Photos[0].Caption != "Diamond top-up\nDelivered in 5 min" {
		t.Fatalf("listed: %+v", page.Photos)
	}
	for name, body := range map[string]any{
		"too long": map[string]any{"caption": strings.Repeat("x", gallery.MaxCaptionRunes+1)},
		"control":  map[string]any{"caption": "a\x07b"},
	} {
		if st, code := agent.errCode("POST", path, body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := viewer.errCode("POST", path, map[string]any{"caption": "x"}); st != 403 {
		t.Errorf("customer caption: %d", st)
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/photos/00000000-0000-4000-8000-000000000000/caption", map[string]any{"caption": "x"}); st != 404 {
		t.Errorf("unknown photo: %d", st)
	}
	if st := agent.call("POST", path, map[string]any{"caption": "   "}, &out); st != 200 || out.Photo.Caption != nil {
		t.Fatalf("clear: %d %+v", st, out.Photo)
	}
}

func TestGalleryLink(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	viewer := e.login("viewer@example.com", "Viewer")
	ca := agent.category("CA")
	st, p, _ := agent.galleryUpload(ca.ID, pngFile(t))
	if st != 201 || p.Link != nil {
		t.Fatalf("upload: %d %+v", st, p)
	}
	path := "/api/agent/gallery/photos/" + p.ID + "/link"
	var out struct{ Photo gallery.Photo }
	body := map[string]any{"link": map[string]any{"text": "  Order now ", "url": " https://example.com/shop?x=1 "}}
	if st := agent.call("POST", path, body, &out); st != 200 || out.Photo.Link == nil ||
		out.Photo.Link.Text != "Order now" || out.Photo.Link.URL != "https://example.com/shop?x=1" {
		t.Fatalf("set: %d %+v", st, out.Photo)
	}
	var page galleryPage
	viewer.call("GET", "/api/gallery/photos", nil, &page)
	if len(page.Photos) != 1 || page.Photos[0].Link == nil || page.Photos[0].Link.URL != "https://example.com/shop?x=1" {
		t.Fatalf("listed: %+v", page.Photos)
	}
	link := func(text, url string) map[string]any {
		return map[string]any{"link": map[string]any{"text": text, "url": url}}
	}
	for name, body := range map[string]any{
		"blank text":   link("  ", "https://example.com"),
		"long text":    link(strings.Repeat("x", gallery.MaxLinkTextRunes+1), "https://example.com"),
		"two lines":    link("a\nb", "https://example.com"),
		"javascript":   link("x", "javascript:alert(1)"),
		"relative":     link("x", "/chat"),
		"no host":      link("x", "https:///path"),
		"credentials":  link("x", "https://user:pw@example.com"),
		"long url":     link("x", "https://example.com/"+strings.Repeat("a", gallery.MaxLinkURLBytes)),
		"blank url":    link("x", ""),
		"space in url": link("x", "https://exa mple.com"),
	} {
		if st, code := agent.errCode("POST", path, body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := viewer.errCode("POST", path, link("x", "https://example.com")); st != 403 {
		t.Errorf("customer link: %d", st)
	}
	if st, _ := agent.errCode("POST", "/api/agent/gallery/photos/00000000-0000-4000-8000-000000000000/link", link("x", "https://example.com")); st != 404 {
		t.Errorf("unknown photo: %d", st)
	}
	if st := agent.call("POST", path, map[string]any{"link": nil}, &out); st != 200 || out.Photo.Link != nil {
		t.Fatalf("clear: %d %+v", st, out.Photo)
	}
}
