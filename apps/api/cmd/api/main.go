// Command api runs the Lucy Queen Zone chat backend.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"lqz/api/internal/config"
	"lqz/api/internal/db"
	"lqz/api/internal/push"
	"lqz/api/internal/server"
	"lqz/api/internal/storage"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "healthcheck":
			os.Exit(healthcheck())
		case "version", "-v", "--version":
			fmt.Println("api", version)
			return
		default:
			fmt.Fprintln(os.Stderr, "usage: api [healthcheck|version]")
			os.Exit(2)
		}
	}
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "api:", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	var handler slog.Handler = slog.NewTextHandler(os.Stdout, nil)
	if cfg.LogFormat == "json" {
		handler = slog.NewJSONHandler(os.Stdout, nil)
	}
	log := slog.New(handler)
	slog.SetDefault(log)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Open(ctx, cfg.DatabaseURL, 10)
	if err != nil {
		return err
	}
	defer pool.Close()
	if _, err := db.Migrate(ctx, pool, log); err != nil {
		return err
	}

	store, err := storage.FromConfig(cfg)
	if err != nil {
		return err
	}
	sender, err := push.LoadFCM(cfg.FCMCredentialsFile)
	if err != nil {
		return err
	}
	app := server.NewApp(cfg, pool, store, log)
	app.EnablePush(sender)
	app.EnableMail(server.MailerFromConfig(app))
	if err := app.SyncAgentLogin(ctx); err != nil {
		return err
	}
	go app.Visitors.RunRetention(ctx, time.Hour)
	go app.Chat.RunSweeper(ctx, time.Hour)
	go app.Settings.RunRetention(ctx, time.Hour)
	go app.Push.Run(ctx, time.Second)
	go app.Outreach.Run(ctx, 5*time.Second)
	ln, err := net.Listen("tcp", cfg.Addr)
	if err != nil {
		return err
	}
	log.Info("listening", "addr", ln.Addr().String(), "public_url", cfg.PublicURL, "admin_url", cfg.AdminURL, "version", version,
		"google", app.Google != nil, "dev_login", cfg.DevLogin,
		"password_login", cfg.PasswordLoginEnabled(), "agents", len(cfg.AgentEmails), "storage", cfg.Storage, "push", app.Push.Enabled(),
		"email", app.Outreach.EmailEnabled())
	if cfg.DevLogin {
		log.Warn("DEV_LOGIN is enabled: anyone can sign in as any email. Never enable it in production.")
	}
	err = server.Run(ctx, ln, app, 15*time.Second)
	log.Info("stopped")
	return err
}

// healthcheck probes /healthz; used by container health checks (the image has no shell or curl).
func healthcheck() int {
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8080"
	}
	if addr[0] == ':' {
		addr = "127.0.0.1" + addr
	}
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://" + addr + "/healthz")
	if err != nil {
		fmt.Fprintln(os.Stderr, "unhealthy:", err)
		return 1
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "unhealthy: status", resp.StatusCode)
		return 1
	}
	return 0
}
