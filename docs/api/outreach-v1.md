# Outreach API v1 — messaging quiet players by chat or email

Owner's request 2026-12-07: from **Quiet players** (web inbox and team app), pick players who
haven't written for a while and send them a chat message or an email. Extends
[agent-v1.md](agent-v1.md) (same errors; agent-only unless noted).

## Rules (enforced by the API, not only the screens)

- **Only quiet players:** a player can be reached only when their own last message is at least
  **15 days** old (`minQuietDays`). Players quiet for less — the 7-day list — are shown but can't
  be picked. Players who never wrote aren't on the list and can't be reached.
- **Cooldown:** after a player is reached on a channel, the same channel is refused for
  **15 days** (`cooldownDays`). Chat and email count separately. A failed email doesn't count.
- **At most 50 players** per send (`maxRecipients`).
- **Email only when set up** (SMTP variables below) and never to a player who unsubscribed.
- `{name}` in the subject or text is replaced by the player's name (their nickname if the team
  gave one, else their Google name). No other placeholders.
- Every send is recorded (who sent, to whom, which channel, the text) in `outreach`.

## Channels

- **chat** — an ordinary agent message in the player's conversation, persisted and broadcast
  like any reply (they see it on the website or in the app; app users get a push when push is
  on). It is sent in the request; the result is `sent`.
- **email** — plain text, from `"<SUPPORT_NAME>" <MAIL_FROM>`, queued in the request (result
  `queued`) and sent by a worker within seconds. Failures are retried (5 attempts, growing
  delay), then marked `failed` and logged. Every email ends with:

  ```
  —
  You get this email because you have an account with <SUPPORT_NAME>.
  To stop these emails: <PUBLIC_URL>/api/email/unsubscribe?t=<token>
  ```

  and carries `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  headers (one-click unsubscribe in Gmail and others).

## Types

```ts
type OutreachChannel = "chat" | "email";

type OutreachConfig = {
  email: boolean;          // SMTP is configured
  minQuietDays: 15;
  cooldownDays: 15;
  maxRecipients: 50;
};

type MessageTemplate = {
  id: string;
  title: string;           // 1–60 characters
  subject: string | null;  // for email; ≤ 150 characters
  body: string;            // 1–4000 characters
  updatedAt: string;
};

type OutreachResult = {
  customerId: string;
  status: "sent" | "queued" | "skipped";
  reason: null | "not_found" | "not_quiet" | "reached_recently" | "unsubscribed";
};
```

`QuietCustomer` ([agent-v1.md](agent-v1.md)) gains:

```ts
lastReached: { chat: string | null; email: string | null };  // last outreach per channel (not failed)
emailUnsubscribed: boolean;
```

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/outreach/config` | `OutreachConfig`. |
| POST | `/api/agent/outreach` | Body `{ channel, customerIds: string[], subject?: string \| null, body: string }`. `customerIds`: 1–50 UUIDs, no duplicates (else 422). `body`: 1–4000 characters after trimming. `subject`: email only, 1–150 characters, required for email; must be absent or null for chat (else 422). Email when not set up → 422 `email_not_configured` message. Returns 200 `{ results: OutreachResult[] }` in the order of `customerIds`: each id is checked on its own, so some can be skipped while others are sent. Rate limit: 10 sends / minute per agent → 429. |
| GET | `/api/agent/outreach/templates` | `{ templates: MessageTemplate[] }`, by title. |
| POST | `/api/agent/outreach/templates` | Body `{ title, subject, body }` → 201 `{ template }`. At most 50 templates (else 422). |
| POST | `/api/agent/outreach/templates/{id}` | Same body → `{ template }`; unknown id → 404. |
| POST | `/api/agent/outreach/templates/{id}/delete` | 204; unknown id → 404. |
| GET | `/api/email/unsubscribe?t=` | **Public.** HTML page asking "Stop emails from <SUPPORT_NAME>?" with one button (a POST to the same URL). A GET never unsubscribes, so link scanners can't. Unknown token → 404 page. |
| POST | `/api/email/unsubscribe?t=` | **Public**, no Origin check (mail apps post from anywhere; it reads and sets no cookie). Records the opt-out, idempotent; HTML "You won't get these emails again." Accepts the one-click form body. Unknown token → 404 page. |

An unsubscribe can't be undone from the inbox (on purpose); it stays until the account is deleted.

## Configuration

| Variable | Notes |
|---|---|
| `SMTP_HOST` | Email is off unless this and `MAIL_FROM` are set. |
| `SMTP_PORT` | Default 587 (STARTTLS). 465 = TLS from the start. |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | Optional (both or neither). |
| `MAIL_FROM` | Sender address, e.g. `support@<your domain>`; the display name is `SUPPORT_NAME`. |

TLS is required except when `SMTP_HOST` is `localhost` / `127.0.0.1` (a local test server).
Any provider with SMTP works (Amazon SES, Postmark, Resend, Brevo…). Before sending for real,
the domain needs SPF, DKIM and DMARC records from the provider, and the provider's rules must
allow the content.

## Database — migration 0020

```
outreach (id uuid pk, customer_id → users cascade, agent_id → users set null,
           channel 'chat'|'email', subject text null, body text,
           status 'sent'|'queued'|'failed', attempts int, run_after timestamptz null,
           error text null, unsubscribe_token text unique null (email),
           created_at, sent_at null)
index (customer_id, channel, created_at desc); index (run_after) where status = 'queued'
email_optouts (user_id pk → users cascade, created_at)
message_templates (id uuid pk, title 1–60, subject ≤150 null, body 1–4000, created_at, updated_at)
```
