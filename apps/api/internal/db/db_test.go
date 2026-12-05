package db_test

import (
	"context"
	"testing"

	"lqz/api/internal/db"
	"lqz/api/internal/testutil"
)

func TestMigrationsApplyAndAreIdempotent(t *testing.T) {
	pool := testutil.DB(t) // applies all migrations
	ctx := context.Background()
	migs, err := db.Migrations()
	if err != nil || len(migs) == 0 || migs[0].Version != 1 {
		t.Fatalf("migrations: %v %v", migs, err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations`).Scan(&n); err != nil || n != len(migs) {
		t.Fatalf("schema_migrations rows = %d, err %v", n, err)
	}
	applied, err := db.Migrate(ctx, pool, testutil.Logger())
	if err != nil || len(applied) != 0 {
		t.Fatalf("second migrate applied %v, err %v", applied, err)
	}
	for _, table := range []string{"users", "sessions", "conversations", "messages"} {
		if _, err := pool.Exec(ctx, "SELECT 1 FROM "+table+" LIMIT 1"); err != nil {
			t.Errorf("table %s: %v", table, err)
		}
	}
	// Emails must be stored lowercased.
	if _, err := pool.Exec(ctx, `INSERT INTO users (email, name) VALUES ('Mixed@Case.com', 'x')`); err == nil {
		t.Error("mixed-case email accepted")
	}
}
