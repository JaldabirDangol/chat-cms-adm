# Vault API v1 — the team's hidden notes behind a PIN

Extends [agent-v1.md](agent-v1.md) (same errors, agents only). Change this file first, then api
and the team app. Owner's request (2026-12-08).

## Decisions

- **One vault for the whole team**, like a phone's hidden album. It holds notes (title + text).
  Every agent who knows the vault PIN sees the same notes.
- **Hidden in the app:** the team app opens it when the **Inbox** title is held for 3 seconds;
  nothing on screen points to it. The web inbox has no vault (not asked for).
- **Its own PIN**, separate from the team password and the phone's lock: **4 to 12 digits**.
  The first agent to open the vault sets it. Changing it needs the current PIN.
- The PIN is stored as a salted **PBKDF2-SHA256** hash (600,000 iterations, as the agent-login
  fingerprint), never in plain text, never in a log.
- **Wrong PINs:** 5 per agent per 15 minutes, then 429 with `Retry-After`. A right PIN clears the
  count.
- **Unlocking gives a vault token** (random, 32 bytes) sent as the `X-Vault-Token` header on the
  vault's other calls. It lasts **15 minutes**, belongs to the session that unlocked it (another
  phone or a signed-out session can't use it), and is kept in the API's memory only: restarting
  the API locks every vault. Changing the PIN ends every other token.
- **Not encryption.** The PIN hides the notes in the app; anyone with database access can read
  them. Don't keep anything there that must survive a database leak (e.g. passwords of other
  services). Notes are kept until deleted (no retention job) and are not in the Export page.
- **Forgot the PIN:** nothing in the app resets it. The owner runs the reset in
  [OPERATIONS.md](../OPERATIONS.md) "Vault PIN", which **deletes every note** and the PIN.
- No WebSocket events: the app reloads the notes when the vault opens and after each change.
- Notes: title 1..100 characters, text 0..10,000 (after trimming the ends), at most 500 notes.

## Types

```ts
type VaultStatus = { pinSet: boolean };
type VaultUnlock = { token: string; expiresAt: string };
type VaultNote = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: AgentRef | null;   // null when that agent was deleted
};
```

## Endpoints

All under `/api/agent`, agents only.

| Method | Path | Notes |
|---|---|---|
| GET | `/vault` | `VaultStatus`. |
| POST | `/vault/pin` | Set or change the PIN. `{ "pin": string, "currentPin"?: string }`. No PIN yet: `currentPin` is ignored (two agents setting the first PIN at once: the second gets 409 `conflict`). PIN set: `currentPin` must be right (wrong → 403 `vault_pin`, counts as a wrong PIN). Bad PIN format → 422. Returns `VaultUnlock` (200). |
| POST | `/vault/unlock` | `{ "pin": string }` → `VaultUnlock`. No PIN set → 409 `conflict`. Wrong → 403 `vault_pin`. Too many wrong → 429. |
| POST | `/vault/lock` | Ends the token in `X-Vault-Token` (if any). 204. |
| GET | `/vault/notes` | Token. `{ notes: VaultNote[] }`, last changed first. |
| POST | `/vault/notes` | Token. `{ "title", "body" }` → 201 `{ note }`. 500 notes → 409 `conflict`. |
| POST | `/vault/notes/{id}` | Token. `{ "title", "body" }` → `{ note }`. Unknown → 404. |
| POST | `/vault/notes/{id}/delete` | Token. 204. Unknown → 404. |

Missing, expired or someone else's token → **403 `vault_locked`**: the app asks for the PIN again.

## Database — migration 0021

```
vault_pin (id boolean pk default true check (id), pin_hash text ('pbkdf2-sha256$iter$salt$key'),
           updated_at timestamptz default now(), updated_by uuid null fk→users on delete set null)
vault_notes (id uuid pk, title text 1–100, body text ≤ 10000, created_at, updated_at,
             created_by / updated_by uuid null fk→users on delete set null)
index on vault_notes (updated_at desc)
```
