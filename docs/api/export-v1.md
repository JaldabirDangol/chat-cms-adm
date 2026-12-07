# Export API v1 — data as CSV (web inbox only)

Owner's request 2026-12-07: an **Export** page in the web inbox (not in the team app for now)
to download the dashboard, the visitors page and the customer list as CSV for Excel or Google
Sheets. Agent-only.

## Files

| File | Built by | Contents |
|---|---|---|
| `dashboard-<date>.csv` | the inbox, from `GET /api/agent/stats` | One row per figure: `section,item,value` — today / this week / this month (customers, new customers, messages from customers and from the team, answered, median first reply in minutes), waiting, total customers, each day of the last 30 days, each hour, each agent this week. |
| `visitors-<days>d-<date>.csv` | the inbox, from `GET /api/agent/visitors` | `section,item,visitors,views` — totals, each day, countries, devices, browsers, systems, sources, pages, and what customers text from. |
| `customers-<date>.csv` | the API (below) | One row per customer. |

Dashboard and visitors files only reshape data the inbox already shows, so they need no new
endpoint. All files: UTF-8 with a byte-order mark (so Excel reads accents), comma-separated,
CRLF line ends, header row first. A cell starting with `=`, `+`, `-`, `@`, tab or CR gets a
leading `'` so a spreadsheet never runs it as a formula.

## Endpoint

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/export/customers.csv?tz=` | `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="customers-<YYYY-MM-DD>.csv"`, `Cache-Control: no-store`. `tz` as in [stats-v1.md](stats-v1.md): times are written in that zone as `YYYY-MM-DD HH:MM`. Every download is logged (agent id, row count). Rate limit: 5 / minute per agent → 429. |

Columns, in order:

```
name, nickname, email, joined, first_message, last_message, messages, from_website, from_app,
scam_alert, scam_reason, team_note, customer_note, last_reached_chat, last_reached_email,
email_unsubscribed
```

- `messages` = the customer's own messages still stored (chat retention removes old ones);
  `from_website` / `from_app` count only messages sent after that was recorded (migration 0018).
- `first_message` / `last_message` = the customer's own messages; empty if none.
- `scam_alert`, `email_unsubscribed`: `yes` or empty.
- Order: newest customer first.

The file holds personal data (emails, notes). It is for the team only: don't share it outside.
