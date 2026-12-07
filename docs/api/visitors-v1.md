# Visitors API v1 — who visits the website, and what customers text from

Extends [agent-v1.md](agent-v1.md) (same errors, agent-only reading). Change this file first,
then api, web and admin.

## Decisions

- **First-party and self-hosted.** The website reports each page it shows to our own API. No
  third-party analytics, no cookie.
- **A visitor is a browser.** The website keeps a random id in `localStorage`
  (`lqz:visitor`). The same person on a phone and a laptop counts twice; clearing site data
  makes a new visitor. The id is never linked to a customer account.
- **Country comes from the browser's time zone** (`Asia/Kathmandu` → Nepal), using the IANA
  zone table in the API. No IP lookup, licence or download. It is an estimate: a traveller
  whose device keeps its home zone counts as home. Unknown zones → `null`.
- **Not stored with a visit:** IP address, full User-Agent, query strings, full referrer URL.
  Only the derived device, browser, system and the referring site's host. (The API's request
  log has the client IP of every request, this one included; logs are kept 14 days.)
- **Known bots are ignored** (by User-Agent); most others never run the page's script.
- Page views are deleted after **13 months** (hourly job).
- **Website or app** is recorded on each customer message when it is sent: `app` when the
  request has `X-Client: lqz-mobile/…`, otherwise `web`. Messages from before migration 0018
  have no value and are reported as `unknown`, never guessed.
- Visits count from the day this is deployed; there is no earlier data.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/api/visits` | **Public**, usual Origin check. `{ visitorId, path, timezone, referrer }` → 204. 120 / min per IP → 429. A bot → 204, nothing stored. |
| GET | `/api/agent/visitors?tz=Asia/Kathmandu&days=30` | Agents. `days` = 7, 30 (default) or 90, else 422. `tz` as in [stats-v1.md](stats-v1.md). |

`POST /api/visits` body:

- `visitorId`: UUID, else 422.
- `path`: starts with `/`, at most 200 characters, no control characters, else 422. Anything
  from `?` or `#` on is dropped.
- `timezone`: IANA name; unknown or empty → country `null`.
- `referrer`: `document.referrer` on the first page of a visit, otherwise `""`. Only the host is
  kept (`www.`, `m.`, `l.`, `lm.` removed). Our own site and Google sign-in → none.

```ts
type Slice = { name: string | null; visitors: number };   // null = unknown (sources: direct)

type VisitorStats = {
  timezone: string;
  generatedAt: string;
  days: 7 | 30 | 90;
  from: string;                 // local midnight, days − 1 days ago
  today: { visitors: number; previousVisitors: number };   // vs yesterday up to the same time
  visitors: number;             // distinct visitors in the period
  previousVisitors: number;     // the `days` days before, up to the same time
  newVisitors: number;          // whose first recorded page view is in the period
  pageViews: number;
  daily: { date: string; visitors: number; pageViews: number }[];  // `days` entries, oldest first
  countries: Slice[];           // ISO 3166-1 alpha-2, all; most visitors first
  devices: Slice[];             // "mobile" | "tablet" | "desktop"
  browsers: Slice[];
  systems: Slice[];
  sources: Slice[];             // referring host of the visitor's first view in the period; top 10
  pages: { path: string; visitors: number; views: number }[];      // top 10
  texting: {                    // customer messages in the same period
    web: { customers: number; messages: number };
    app: { customers: number; messages: number };
    bothCustomers: number;      // used both; counted in web and in app
    unknownMessages: number;    // sent before this was recorded
  };
};
```

Each visitor counts once per breakdown: country, device, browser and system are taken from
their latest view in the period.

## Database — migration 0018

0014–0017 belong to the mobile branch; migrations apply by number, so gaps are fine.

```
messages.sent_from text null ('web' | 'app')
page_views (id bigint identity pk, visitor_id uuid, created_at timestamptz default now(),
            path text 1–200, referrer text null, country text null (2 letters),
            device text, browser text null, os text null)
index on (created_at), (visitor_id, created_at)
```
