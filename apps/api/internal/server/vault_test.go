package server

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"lqz/api/internal/vault"
)

// Tests for docs/api/vault-v1.md.

// vaultCall is call with the X-Vault-Token header; it returns the status and the error code.
func (c *client) vaultCall(method, path, token string, body, out any) (int, string) {
	c.e.t.Helper()
	resp, data := c.request(method, path, body, map[string]string{vaultTokenHeader: token})
	var env struct{ Error struct{ Code string } }
	if len(data) > 0 {
		_ = json.Unmarshal(data, &env)
		if out != nil && resp.StatusCode < 300 {
			if err := json.Unmarshal(data, out); err != nil {
				c.e.t.Fatalf("%s %s: decode %q: %v", method, path, data, err)
			}
		}
	}
	return resp.StatusCode, env.Error.Code
}

func TestVault(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	alice := e.login("alice@example.com", "Alice")

	// Agents only.
	if st, _ := alice.errCode("GET", "/api/agent/vault", nil); st != 403 {
		t.Fatalf("customer status: %d", st)
	}
	if st, _ := e.anon().errCode("POST", "/api/agent/vault/unlock", map[string]string{"pin": "1234"}); st != 401 {
		t.Fatalf("anon unlock: %d", st)
	}

	// No PIN yet: unlock is a conflict, notes are locked.
	var status vault.Status
	if st := agent.call("GET", "/api/agent/vault", nil, &status); st != 200 || status.PinSet {
		t.Fatalf("status: %d %+v", st, status)
	}
	if st, code := agent.errCode("POST", "/api/agent/vault/unlock", map[string]string{"pin": "1234"}); st != 409 || code != "conflict" {
		t.Fatalf("unlock without pin: %d %s", st, code)
	}
	if st, code := agent.vaultCall("GET", "/api/agent/vault/notes", "", nil, nil); st != 403 || code != vault.CodeLocked {
		t.Fatalf("notes without token: %d %s", st, code)
	}

	// PIN format.
	for _, bad := range []string{"", "123", "1234567890123", "12a4", " 1234", "١٢٣٤"} {
		if st, _ := agent.errCode("POST", "/api/agent/vault/pin", map[string]string{"pin": bad}); st != 422 {
			t.Errorf("pin %q: %d", bad, st)
		}
	}

	// First PIN: gives a token.
	var first vault.Unlock
	if st := agent.call("POST", "/api/agent/vault/pin", map[string]string{"pin": "2468"}, &first); st != 200 || first.Token == "" ||
		time.Until(first.ExpiresAt) < 14*time.Minute {
		t.Fatalf("set pin: %d %+v", st, first)
	}
	agent.call("GET", "/api/agent/vault", nil, &status)
	if !status.PinSet {
		t.Fatal("pin not set")
	}
	// The stored PIN is a fingerprint, not the digits.
	var stored string
	if err := e.app.Pool.QueryRow(t.Context(), "SELECT pin_hash FROM vault_pin").Scan(&stored); err != nil ||
		strings.Contains(stored, "2468") || !strings.HasPrefix(stored, "pbkdf2-sha256$") {
		t.Fatalf("stored pin: %q %v", stored, err)
	}

	// Notes: create, list, update, delete.
	tok := first.Token
	var created struct{ Note vault.Note }
	if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes", tok,
		map[string]string{"title": "  Bank \t", "body": "\n line one\nline two \n"}, &created); st != 201 ||
		created.Note.Title != "Bank" || created.Note.Body != "line one\nline two" ||
		created.Note.UpdatedBy == nil || created.Note.UpdatedBy.Name != "Agent" {
		t.Fatalf("create: %d %+v", st, created.Note)
	}
	var second struct{ Note vault.Note }
	agent.vaultCall("POST", "/api/agent/vault/notes", tok, map[string]string{"title": "Wi-Fi", "body": ""}, &second)
	for _, bad := range []map[string]string{
		{"title": " ", "body": "x"},
		{"title": strings.Repeat("a", 101), "body": ""},
		{"title": "two\nlines", "body": ""},
		{"title": "ok", "body": strings.Repeat("a", 10_001)},
		{"title": "ok", "body": "bell\a"},
	} {
		if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes", tok, bad, nil); st != 422 {
			t.Errorf("bad note %q: %d", bad["title"], st)
		}
	}
	var updated struct{ Note vault.Note }
	if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes/"+created.Note.ID, tok,
		map[string]string{"title": "Bank 2", "body": "changed"}, &updated); st != 200 || updated.Note.Body != "changed" {
		t.Fatalf("update: %d %+v", st, updated.Note)
	}
	var list struct{ Notes []vault.Note }
	if st, _ := agent.vaultCall("GET", "/api/agent/vault/notes", tok, nil, &list); st != 200 ||
		len(list.Notes) != 2 || list.Notes[0].Title != "Bank 2" {
		t.Fatalf("list: %d %+v", st, list.Notes)
	}
	if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes/"+second.Note.ID+"/delete", tok, nil, nil); st != 204 {
		t.Fatalf("delete: %d", st)
	}
	if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes/"+second.Note.ID+"/delete", tok, nil, nil); st != 404 {
		t.Fatalf("delete again: %d", st)
	}
	if st, _ := agent.vaultCall("POST", "/api/agent/vault/notes/not-a-uuid", tok, map[string]string{"title": "x", "body": ""}, nil); st != 404 {
		t.Fatalf("update bad id: %d", st)
	}

	// A token belongs to its session: the same agent on another phone must unlock.
	other := e.loginFresh("agent@lqz.test", "Agent")
	if st, code := other.vaultCall("GET", "/api/agent/vault/notes", tok, nil, nil); st != 403 || code != vault.CodeLocked {
		t.Fatalf("other session: %d %s", st, code)
	}
	var otherTok vault.Unlock
	if st := other.call("POST", "/api/agent/vault/unlock", map[string]string{"pin": "2468"}, &otherTok); st != 200 {
		t.Fatalf("unlock: %d", st)
	}
	if st, _ := other.vaultCall("GET", "/api/agent/vault/notes", otherTok.Token, nil, &list); st != 200 || len(list.Notes) != 1 {
		t.Fatalf("other list: %d", st)
	}

	// Lock ends the token.
	if st, _ := other.vaultCall("POST", "/api/agent/vault/lock", otherTok.Token, nil, nil); st != 204 {
		t.Fatalf("lock: %d", st)
	}
	if st, _ := other.vaultCall("GET", "/api/agent/vault/notes", otherTok.Token, nil, nil); st != 403 {
		t.Fatalf("after lock: %d", st)
	}

	// Changing the PIN needs the current one, and ends every other token.
	other.call("POST", "/api/agent/vault/unlock", map[string]string{"pin": "2468"}, &otherTok)
	if st, code := agent.errCode("POST", "/api/agent/vault/pin", map[string]string{"pin": "13579", "currentPin": "0000"}); st != 403 || code != vault.CodeWrongPin {
		t.Fatalf("change with wrong pin: %d %s", st, code)
	}
	var changed vault.Unlock
	if st := agent.call("POST", "/api/agent/vault/pin", map[string]string{"pin": "13579", "currentPin": "2468"}, &changed); st != 200 {
		t.Fatalf("change: %d", st)
	}
	if st, _ := other.vaultCall("GET", "/api/agent/vault/notes", otherTok.Token, nil, nil); st != 403 {
		t.Fatalf("old token after change: %d", st)
	}
	if st, _ := agent.vaultCall("GET", "/api/agent/vault/notes", changed.Token, nil, nil); st != 200 {
		t.Fatalf("new token: %d", st)
	}
	if st, _ := other.errCode("POST", "/api/agent/vault/unlock", map[string]string{"pin": "2468"}); st != 403 {
		t.Fatalf("old pin: %d", st)
	}

	// Signing out ends the session, and the token with it.
	other.call("POST", "/api/agent/vault/unlock", map[string]string{"pin": "13579"}, &otherTok)
	other.call("POST", "/api/auth/logout", nil, nil)
	if st, _ := other.vaultCall("GET", "/api/agent/vault/notes", otherTok.Token, nil, nil); st != 401 {
		t.Fatalf("after logout: %d", st)
	}
}

func TestVaultWrongPins(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	agent.call("POST", "/api/agent/vault/pin", map[string]string{"pin": "1111"}, nil)

	// A right PIN clears the count.
	for range vault.MaxWrongPins - 1 {
		agent.errCode("POST", "/api/agent/vault/unlock", map[string]string{"pin": "9999"})
	}
	if st := agent.call("POST", "/api/agent/vault/unlock", map[string]string{"pin": "1111"}, nil); st != 200 {
		t.Fatalf("right pin after 4 wrong: %d", st)
	}

	// Five wrong (a malformed one counts too), then even the right PIN waits.
	for i := range vault.MaxWrongPins {
		pin := "9999"
		if i == 0 {
			pin = "x"
		}
		if st, code := agent.errCode("POST", "/api/agent/vault/unlock", map[string]string{"pin": pin}); st != 403 || code != vault.CodeWrongPin {
			t.Fatalf("wrong %d: %d %s", i, st, code)
		}
	}
	resp, _ := agent.request("POST", "/api/agent/vault/unlock", map[string]string{"pin": "1111"}, nil)
	if resp.StatusCode != 429 || resp.Header.Get("Retry-After") == "" {
		t.Fatalf("locked out: %d %q", resp.StatusCode, resp.Header.Get("Retry-After"))
	}
	// Changing the PIN is guarded by the same count.
	if st, _ := agent.errCode("POST", "/api/agent/vault/pin", map[string]string{"pin": "2222", "currentPin": "1111"}); st != 429 {
		t.Fatalf("change while locked out: %d", st)
	}
}

func TestVaultTokenExpires(t *testing.T) {
	e := newEnv(t)
	now := time.Now()
	e.app.Vault.SetClock(func() time.Time { return now })
	agent := e.login("agent@lqz.test", "Agent")
	var u vault.Unlock
	agent.call("POST", "/api/agent/vault/pin", map[string]string{"pin": "1234"}, &u)
	if st, _ := agent.vaultCall("GET", "/api/agent/vault/notes", u.Token, nil, nil); st != 200 {
		t.Fatalf("fresh: %d", st)
	}
	now = now.Add(vault.TokenTTL + time.Second)
	if st, code := agent.vaultCall("GET", "/api/agent/vault/notes", u.Token, nil, nil); st != 403 || code != vault.CodeLocked {
		t.Fatalf("expired: %d %s", st, code)
	}
}
