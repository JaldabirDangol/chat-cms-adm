package server

import (
	"bytes"
	"html/template"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/export"
	"lqz/api/internal/httpx"
	"lqz/api/internal/mail"
	"lqz/api/internal/outreach"
)

// EnableMail turns email on with sender (docs/api/outreach-v1.md).
func (a *App) EnableMail(sender mail.Sender) {
	if sender == nil {
		return
	}
	a.Outreach = outreach.NewService(a.Pool, a.Chat, sender, a.supportName(), a.Cfg.PublicURL, a.Log)
}

// MailerFromConfig returns the SMTP sender, or nil when email is not configured.
func MailerFromConfig(a *App) mail.Sender {
	if !a.Cfg.MailEnabled() {
		return nil
	}
	c := a.Cfg.SMTP
	return &mail.SMTP{Host: c.Host, Port: c.Port, Username: c.Username, Password: c.Password,
		From: c.From, FromName: a.supportName()}
}

func (a *App) agentOutreachConfig(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, a.Outreach.Config())
}

func (a *App) agentOutreachSend(w http.ResponseWriter, r *http.Request) {
	var in outreach.Input
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	res, err := a.Outreach.Send(r.Context(), currentUser(r), in, time.Now())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]outreach.Result{"results": res})
}

func (a *App) agentTemplates(w http.ResponseWriter, r *http.Request) {
	ts, err := a.Outreach.Templates(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string][]outreach.Template{"templates": ts})
}

func (a *App) agentCreateTemplate(w http.ResponseWriter, r *http.Request) {
	var in outreach.TemplateInput
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	t, err := a.Outreach.CreateTemplate(r.Context(), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]outreach.Template{"template": t})
}

func (a *App) agentUpdateTemplate(w http.ResponseWriter, r *http.Request) {
	var in outreach.TemplateInput
	if err := httpx.Decode(w, r, &in); err != nil {
		a.fail(w, r, err)
		return
	}
	t, err := a.Outreach.UpdateTemplate(r.Context(), chi.URLParam(r, "id"), in)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]outreach.Template{"template": t})
}

func (a *App) agentDeleteTemplate(w http.ResponseWriter, r *http.Request) {
	if err := a.Outreach.DeleteTemplate(r.Context(), chi.URLParam(r, "id")); err != nil {
		a.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---- unsubscribe pages (public) ----

var unsubscribePage = template.Must(template.New("u").Parse(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>{{.Title}}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1d1024;color:#f8eedc;font:16px/1.5 system-ui,sans-serif}
main{max-width:28rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .75rem}p{color:#d9c8d6;margin:0 0 1.5rem}
button{min-height:44px;padding:0 1.5rem;border:0;border-radius:999px;background:#f5c23a;color:#1d1024;font:inherit;font-weight:700;cursor:pointer}
button:focus-visible{outline:3px solid #f25cc0;outline-offset:2px}</style></head>
<body><main><h1>{{.Title}}</h1><p>{{.Text}}</p>{{if .Form}}<form method="post"><button type="submit">Stop emails</button></form>{{end}}</main></body></html>`))

type unsubscribeView struct {
	Title, Text string
	Form        bool
}

func (a *App) writeUnsubscribePage(w http.ResponseWriter, status int, v unsubscribeView) {
	var b bytes.Buffer
	if err := unsubscribePage.Execute(&b, v); err != nil {
		http.Error(w, "Something went wrong.", http.StatusInternalServerError)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
	w.WriteHeader(status)
	_, _ = w.Write(b.Bytes())
}

var invalidLink = unsubscribeView{Title: "This link doesn’t work",
	Text: "It may be incomplete. Open the link from the email again."}

func (a *App) unsubscribeForm(w http.ResponseWriter, r *http.Request) {
	ok, err := a.Outreach.TokenExists(r.Context(), r.URL.Query().Get("t"))
	if err != nil {
		a.logErr(r, err)
		a.writeUnsubscribePage(w, http.StatusInternalServerError, unsubscribeView{Title: "Something went wrong", Text: "Please try again later."})
		return
	}
	if !ok {
		a.writeUnsubscribePage(w, http.StatusNotFound, invalidLink)
		return
	}
	a.writeUnsubscribePage(w, http.StatusOK, unsubscribeView{Title: "Stop emails from " + a.supportName() + "?",
		Text: "You won’t get emails like this one again. Your account and chat stay as they are.", Form: true})
}

func (a *App) unsubscribe(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<10) // the one-click form body is tiny
	ok, err := a.Outreach.Unsubscribe(r.Context(), r.URL.Query().Get("t"))
	if err != nil {
		a.logErr(r, err)
		a.writeUnsubscribePage(w, http.StatusInternalServerError, unsubscribeView{Title: "Something went wrong", Text: "Please try again later."})
		return
	}
	if !ok {
		a.writeUnsubscribePage(w, http.StatusNotFound, invalidLink)
		return
	}
	a.writeUnsubscribePage(w, http.StatusOK, unsubscribeView{Title: "You’re unsubscribed",
		Text: "You won’t get these emails again."})
}

// ---- export (docs/api/export-v1.md) ----

func (a *App) agentExportCustomers(w http.ResponseWriter, r *http.Request) {
	loc, err := chat.StatsLocation(r.URL.Query().Get("tz"))
	if err != nil {
		a.fail(w, r, err)
		return
	}
	agent := currentUser(r)
	if ok, _ := a.exportLimiter.Allow(agent.ID); !ok {
		a.fail(w, r, httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many downloads. Wait a minute and try again."))
		return
	}
	// Build in memory first so a database error becomes a normal error response, not half a file.
	var b bytes.Buffer
	n, err := export.Customers(r.Context(), a.Pool, &b, loc)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	a.Log.Info("export: customers downloaded", "id", httpx.GetRequestID(r.Context()), "agent", agent.ID,
		"session", auth.FromContext(r.Context()).ID, "rows", n)
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="customers-`+time.Now().In(loc).Format("2006-01-02")+`.csv"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(b.Bytes())
}
