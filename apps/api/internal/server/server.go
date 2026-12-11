// Package server assembles the HTTP application: routes, middleware, thin handlers and the
// graceful-shutdown loop.
package server

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/account"
	"lqz/api/internal/appversion"
	"lqz/api/internal/auth"
	"lqz/api/internal/avatars"
	"lqz/api/internal/cashout"
	"lqz/api/internal/chat"
	"lqz/api/internal/config"
	"lqz/api/internal/gallery"
	"lqz/api/internal/httpx"
	"lqz/api/internal/livewins"
	"lqz/api/internal/outreach"
	"lqz/api/internal/push"
	"lqz/api/internal/realtime"
	"lqz/api/internal/settings"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
	"lqz/api/internal/vault"
	"lqz/api/internal/visitors"
)

// App holds the wired services.
type App struct {
	Cfg      *config.Config
	Log      *slog.Logger
	Pool     *pgxpool.Pool
	Users    *users.Service
	Sessions *auth.Sessions
	Chat     *chat.Service
	Gallery  *gallery.Service
	Settings *settings.Service
	LiveWins *livewins.Service
	Avatars  *avatars.Service
	Visitors *visitors.Service
	Vault    *vault.Service // the team's hidden notes
	Cashout  *cashout.Service
	Hub      *realtime.Hub
	Handoffs *auth.Handoffs    // mobile sign-in codes
	Account  *account.Service  // account deletion
	Push     *push.Service     // notifications to the apps; off until EnablePush
	Outreach *outreach.Service // messaging quiet players; email off until EnableMail
	Google   *auth.Google      // nil when Google sign-in is not configured
	Store    storage.Store
	Versions *appversion.Source // forced-update minimums (env floor + Mino)

	ipLimiter *auth.Limiter // dev-login and OAuth start: 10 / min per IP

	visitLimiter *auth.Limiter // page views: 120 / min per IP

	exportLimiter *auth.Limiter // customer CSV: 5 / min per agent
}

// NewApp wires services from configuration.
func NewApp(cfg *config.Config, pool *pgxpool.Pool, store storage.Store, log *slog.Logger) *App {
	hub := realtime.NewHub(log)
	a := &App{
		Cfg: cfg, Log: log, Pool: pool, Hub: hub, Store: store,
		Users:     users.NewService(pool, cfg.AgentEmails),
		Sessions:  auth.NewSessions(pool, cfg.SessionTTL),
		Chat:      chat.NewService(pool, hub, store, log),
		Gallery:   gallery.NewService(pool, store, log),
		Settings:  settings.NewService(pool, store, log),
		LiveWins:  livewins.NewService(pool, log),
		Avatars:   avatars.NewService(pool, store, log),
		ipLimiter: auth.NewLimiter(10, time.Minute),
	}
	a.Handoffs = auth.NewHandoffs(pool)
	a.Versions = appversion.NewSource(cfg.MobileMinVersionCustomer, cfg.MobileMinVersionTeam,
		appversion.Mino{URL: cfg.MinoURL, Site: cfg.MinoSite, Token: cfg.MinoToken}, log)
	a.Account = account.NewService(pool, store, hub, log)
	a.Push = push.NewService(pool, nil, cfg.SupportName, log)
	a.Visitors = visitors.NewService(pool, cfg.PublicURL, log)
	a.Vault = vault.NewService(pool, log)
	a.Cashout = cashout.NewService(pool, store, log)
	a.visitLimiter = auth.NewLimiter(120, time.Minute)
	a.exportLimiter = auth.NewLimiter(5, time.Minute)
	a.Outreach = outreach.NewService(pool, a.Chat, nil, a.supportName(), cfg.PublicURL, log)
	hub.Directory = a.Chat
	hub.SupportName = cfg.SupportName
	a.Chat.SupportName = cfg.SupportName
	if cfg.GoogleEnabled() {
		const callback = "/api/auth/google/callback"
		a.Google = &auth.Google{ClientID: cfg.GoogleClientID, ClientSecret: cfg.GoogleClientSecret,
			RedirectURIs: map[string]string{auth.AppWeb: cfg.PublicURL + callback, auth.AppAdmin: cfg.AdminURL + callback,
				// The customer app signs in through the website's callback, then a handoff code.
				auth.AppMobile: cfg.PublicURL + callback}}
	}
	return a
}

// Handler returns the root HTTP handler.
func (a *App) Handler() http.Handler {
	r := chi.NewRouter()
	if a.Cfg.TrustProxy {
		r.Use(proxyIP)
	}
	r.Use(httpx.RequestID, requestLog(a.Log), recoverer(a.Log), securityHeaders, deadlines)

	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := a.Pool.Ping(ctx); err != nil {
			httpx.JSON(w, http.StatusServiceUnavailable, map[string]string{"status": "database unavailable"})
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	r.Route("/api", func(r chi.Router) {
		r.Use(a.csrf)
		r.NotFound(func(w http.ResponseWriter, r *http.Request) { a.fail(w, r, httpx.ErrNotFound) })
		r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
			a.fail(w, r, httpx.Errorf(http.StatusMethodNotAllowed, httpx.CodeBadRequest, "Method not allowed."))
		})

		r.Post("/visits", a.recordVisit) // public (docs/api/visitors-v1.md)
		r.Get("/auth/config", a.authConfig)
		r.Get("/auth/google/start", a.googleStart)
		r.Get("/auth/google/callback", a.googleCallback)
		r.Post("/auth/dev-login", a.devLogin)
		r.Post("/auth/password", a.passwordLogin)
		r.Post("/auth/logout", a.logout)
		r.Post("/auth/mobile/exchange", a.mobileExchange) // no Origin check, see csrf
		r.Get("/app/config", a.appConfig)                 // public (mobile apps)
		r.With(a.requireUser).Get("/me", a.me)
		r.With(a.requireUser).Post("/me/delete", a.meDelete)
		r.With(a.requireUser).Get("/me/sessions", a.meSessions)
		r.With(a.requireUser).Post("/me/sessions/{id}/revoke", a.meRevokeSession)
		r.With(a.requireUser).Post("/me/push-device", a.mePushDevice)
		r.With(a.requireUser).Post("/me/push-device/delete", a.mePushDeviceDelete)
		r.Get("/live-wins", a.publicLiveWins) // public (docs/api/live-wins-v1.md)
		// Public: the link at the end of every outreach email (docs/api/outreach-v1.md).
		r.Get("/email/unsubscribe", a.unsubscribeForm)
		r.Post("/email/unsubscribe", a.unsubscribe)

		r.Method(http.MethodGet, "/ws", &realtime.Handler{Hub: a.Hub, Sessions: a.Sessions,
			AllowedOrigins: a.Cfg.AllowedOrigins(), LogErr: a.logErr})

		r.Group(func(r chi.Router) {
			r.Use(a.requireUser)
			r.Post("/attachments", a.uploadAttachment)
			// Gallery: read by any signed-in user (docs/api/gallery-v1.md).
			r.Get("/gallery", a.galleryCategories)
			r.Get("/gallery/photos", a.galleryPhotos)
			r.Get("/gallery/photos/{id}", a.galleryPhotoFile)
			r.Get("/attachments/{id}", a.downloadAttachment)
			// Profile picture, any role (docs/api/profile-v1.md).
			r.Post("/me/avatar", a.meAvatarUpload)
			r.Post("/me/avatar/delete", a.meAvatarDelete)
			r.Get("/avatars/{id}", a.avatarFile)
			r.Get("/payout-tags/{id}", a.payoutTagFile) // owner or agent (docs/api/cashout-v1.md)
		})
		r.Group(func(r chi.Router) { // payout tag: players only
			r.Use(a.requireUser, requireRole(users.RoleCustomer))
			r.Get("/me/payout-tags", a.meListPayoutTags)
			r.Post("/me/payout-tags", a.meAddPayoutTag)
			r.Post("/me/payout-tags/{id}", a.meUpdatePayoutTag)
			r.Post("/me/payout-tags/{id}/delete", a.meDeletePayoutTag)
		})

		r.Route("/chat", func(r chi.Router) {
			r.Get("/status", a.chatStatus) // public
			r.Group(func(r chi.Router) {
				r.Use(a.requireUser, requireRole(users.RoleCustomer))
				r.Get("/conversation", a.customerConversation)
				r.Get("/conversation/messages", a.customerMessages)
				r.Post("/conversation/messages", a.customerSend)
				r.Post("/conversation/read", a.customerRead)
				r.Get("/note", a.customerGetNote)
				r.Post("/note", a.customerSetNote)
			})
		})
		r.Route("/agent", func(r chi.Router) {
			r.Use(a.requireUser, requireRole(users.RoleAgent))
			r.Get("/conversations", a.agentConversations)
			r.Get("/conversations/counts", a.agentCounts)
			r.Get("/conversations/{id}", a.agentConversation)
			r.Post("/conversations/{id}/assign", a.agentAssign)
			r.Post("/conversations/{id}/close", a.agentClose)
			r.Post("/conversations/{id}/reopen", a.agentReopen)
			r.Post("/conversations/{id}/read", a.agentRead)
			r.Get("/conversations/{id}/messages", a.agentMessages)
			r.Post("/conversations/{id}/messages", a.agentSend)
			r.Get("/customers", a.agentSearchCustomers)
			r.Get("/customers/online", a.agentOnlineCustomers)
			r.Get("/customers/quiet", a.agentQuietCustomers)
			r.Get("/outreach/config", a.agentOutreachConfig)
			r.Post("/outreach", a.agentOutreachSend)
			r.Get("/outreach/templates", a.agentTemplates)
			r.Post("/outreach/templates", a.agentCreateTemplate)
			r.Post("/outreach/templates/{id}", a.agentUpdateTemplate)
			r.Post("/outreach/templates/{id}/delete", a.agentDeleteTemplate)
			r.Get("/export/customers.csv", a.agentExportCustomers)
			r.Get("/customers/{id}", a.agentCustomer)
			r.Post("/customers/{id}/notes", a.agentSetNotes)
			r.Post("/customers/{id}/scam", a.agentSetScam)
			r.Get("/agents", a.agentList)
			r.Get("/stats", a.agentStats)
			r.Get("/visitors", a.agentVisitors)
			r.Post("/gallery/categories", a.galleryCreateCategory)
			r.Post("/gallery/categories/order", a.galleryReorder)
			r.Post("/gallery/categories/{id}", a.galleryRenameCategory)
			r.Post("/gallery/categories/{id}/delete", a.galleryDeleteCategory)
			r.Post("/gallery/photos", a.galleryUpload)
			r.Post("/gallery/photos/{id}/move", a.galleryMovePhoto)
			r.Post("/gallery/photos/{id}/caption", a.galleryCaptionPhoto)
			r.Post("/gallery/photos/{id}/link", a.galleryLinkPhoto)
			r.Post("/gallery/photos/{id}/audience", a.galleryAudiencePhoto)
			r.Post("/gallery/photos/{id}/delete", a.galleryDeletePhoto)
			r.Get("/settings", a.agentSettings)
			r.Post("/settings/chat-retention", a.agentSetChatRetention)
			r.Post("/settings/live-wins-banner", a.agentSetLiveWinsBanner)
			r.Get("/live-wins", a.agentLiveWins)
			r.Post("/live-wins", a.agentCreateLiveWin)
			r.Post("/live-wins/{id}/delete", a.agentDeleteLiveWin)
			// The team's hidden notes behind a PIN (docs/api/vault-v1.md).
			r.Get("/cashouts", a.agentCashouts)
			r.Post("/cashouts", a.agentCreateCashout)
			r.Post("/cashouts/{id}/clear", a.agentClearCashout)
			r.Get("/vault", a.agentVaultStatus)
			r.Post("/vault/pin", a.agentVaultSetPin)
			r.Post("/vault/unlock", a.agentVaultUnlock)
			r.Post("/vault/lock", a.agentVaultLock)
			r.Group(func(r chi.Router) {
				r.Use(a.requireVault)
				r.Get("/vault/notes", a.agentVaultNotes)
				r.Post("/vault/notes", a.agentVaultCreateNote)
				r.Post("/vault/notes/{id}", a.agentVaultUpdateNote)
				r.Post("/vault/notes/{id}/delete", a.agentVaultDeleteNote)
			})
		})
	})
	return r
}

func (a *App) logErr(r *http.Request, err error) {
	a.Log.Error("request failed", "id", httpx.GetRequestID(r.Context()), "method", r.Method, "path", r.URL.Path, "err", err)
}

func (a *App) fail(w http.ResponseWriter, r *http.Request, err error) {
	httpx.WriteError(w, r, err, a.logErr)
}

// csrf rejects state-changing requests that do not come from the website's or the agent
// dashboard's origin. Requests authenticated only by a bearer header (the apps) are exempt:
// a browser never attaches one by itself, so there is no ambient credential to forge with.
func (a *App) csrf(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if !auth.BearerOnly(r) && !auth.AppRequestWithoutCookie(r) && !csrfExempt[r.URL.Path] &&
				!auth.SameOrigin(r, a.Cfg.AllowedOrigins()) {
				a.Log.Warn("cross-origin request rejected", "id", httpx.GetRequestID(r.Context()),
					"path", r.URL.Path, "origin", r.Header.Get("Origin"), "allowed", a.Cfg.AllowedOrigins())
				a.fail(w, r, httpx.Errorf(http.StatusForbidden, httpx.CodeForbidden, "Cross-origin request rejected."))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// csrfExempt are state-changing endpoints that read no cookie and set none, so a forged
// cross-site request gains nothing: the app's handoff exchange (a native app sends no Origin)
// and email unsubscribe (mail apps post one-click unsubscribes from their own servers; the
// secret is the token in the URL).
var csrfExempt = map[string]bool{"/api/auth/mobile/exchange": true, "/api/email/unsubscribe": true}

func (a *App) requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sess, err := a.Sessions.Lookup(r.Context(), auth.SessionToken(r))
		if errors.Is(err, auth.ErrNoSession) {
			a.fail(w, r, httpx.ErrUnauthorized)
			return
		}
		if err != nil {
			a.fail(w, r, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(auth.WithSession(r.Context(), sess)))
	})
}

func requireRole(role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if auth.FromContext(r.Context()).User.Role != role {
				httpx.WriteError(w, r, httpx.ErrForbidden, nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func currentUser(r *http.Request) users.User { return auth.FromContext(r.Context()).User }

// queryLimit parses ?limit= (absent → 0, meaning the default).
func queryLimit(r *http.Request) (int, error) {
	v := r.URL.Query().Get("limit")
	if v == "" {
		return 0, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 1 {
		return 0, httpx.Validation("limit must be a positive integer.")
	}
	return n, nil
}

// Run serves on ln until ctx is cancelled, then shuts down gracefully: stop accepting, close
// WebSockets with 1001, drain HTTP requests (up to drain), and return. The caller closes the
// database pool afterwards.
func Run(ctx context.Context, ln net.Listener, a *App, drain time.Duration) error {
	srv := &http.Server{
		Handler:           a.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    64 << 10,
		ErrorLog:          slog.NewLogLogger(a.Log.Handler(), slog.LevelWarn),
		BaseContext:       func(net.Listener) context.Context { return context.WithoutCancel(ctx) },
	}
	errc := make(chan error, 1)
	go func() {
		if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
			errc <- err
		}
		close(errc)
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	a.Log.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), drain)
	defer cancel()
	a.Hub.Close() // refuse new sockets, close existing ones with 1001
	err := srv.Shutdown(shutdownCtx)
	if remaining := time.Until(deadlineOf(shutdownCtx)); !a.Hub.Wait(max(remaining, 0)) {
		a.Log.Warn("websockets did not close in time")
	}
	return err
}

func deadlineOf(ctx context.Context) time.Time {
	d, _ := ctx.Deadline()
	return d
}
