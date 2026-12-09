# Payout tag and Cashout API v1

Extends [chat-v1.md](chat-v1.md) and [agent-v1.md](agent-v1.md) (same errors, CSRF). Owner's request
(2026-12-09). Change this file first, then api, web and the inbox.

## Decisions

- **Payout tag** = where the player wants to be paid: a **tag name** (e.g. a Cash App `$cashtag`;
  the app does not interpret it) and an optional **image** (QR code or screenshot). A player can
  keep **up to 5 tags** (owner, 2026-12-09: several payment apps). The player manages them from
  **Profile** and from the **chat header** (website and customer app); agents see all of them in
  the customer panel and on the cashout row. Agents never edit them.
- The image follows the profile-picture rules: JPEG, PNG, GIF or WebP, metadata stripped, **2 MB**,
  stored in the attachment store. Only the owner and agents can load it (others 404).
- **Cashout** = a player the team has put "in cashout" with an **amount** and an optional note.
  **One pending cashout per player** (a second one → 409; clear it, then add a new one).
  **Clear** marks it done; cleared rows stay (history) and show under *Cleared*.
- **Amount** is `amountCents` (integer, 1 .. 100,000,000). No currency is stored or shown: the
  business has not stated one.
- Agents only; any agent can clear any cashout. No WebSocket events: lists refetch every 15 s
  and after each change.
- Rate limit for tag changes: 20 per 10 minutes per player (429).

## Types

```ts
type PayoutTag = { id: string; name: string; imageUrl: string | null; updatedAt: string };
type Cashout = {
  id: string;
  customer: { id: string; name: string; avatarUrl: string | null; payoutTags: PayoutTag[] };
  conversationId: string | null;
  amountCents: number;
  note: string | null;
  status: "pending" | "cleared";
  createdAt: string;
  createdBy: AgentRef | null;
  clearedAt: string | null;
  clearedBy: AgentRef | null;
};
```

`CustomerProfile` (agent-v1) gains `payoutTags: PayoutTag[]` and `cashout: Cashout | null`
(the pending one, with `customer.payoutTags` repeated).

## Player endpoints (customers only; agents 403)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/me/payout-tags` | `{ payoutTags: PayoutTag[] }`, oldest first. |
| POST | `/api/me/payout-tags` | Add a tag. `multipart/form-data`: `name` (1..60 characters after trimming, required) and optional `file` (image). → 201 `{ payoutTag }`. A 6th tag → 409 `conflict`. Bad name / not an image → 422; > 2 MB → 413; 429. |
| POST | `/api/me/payout-tags/{id}` | Change one of the player's tags: same form, plus optional `removeImage=true`. Without `file` the current image is kept. → `{ payoutTag }`. Not theirs / unknown → 404. |
| POST | `/api/me/payout-tags/{id}/delete` | Removes that tag and its image. 204. Idempotent. |
| GET | `/api/payout-tags/{id}` | The image (the id inside `imageUrl`, not the tag id). Owner or agent, else 404. `private, immutable` cache, `nosniff`, sandbox CSP. |

## Agent endpoints (`/api/agent`)

| Method | Path | Notes |
|---|---|---|
| GET | `/cashouts?status=pending\|cleared` | `{ cashouts: Cashout[], pendingCount: number }`. Default `pending`, oldest first; `cleared`: newest first, last 100. |
| POST | `/cashouts` | `{ customerId, amountCents, note? }` → 201 `{ cashout }`. Unknown customer → 404; bad amount / note > 500 → 422; already pending → 409 `conflict`. |
| POST | `/cashouts/{id}/clear` | → `{ cashout }`. Already cleared → returned unchanged (idempotent). Unknown → 404. |

## Database — migration 0022

```
payout_tags (id pk, customer_id → users cascade, name, file_id uuid null unique, content_type null, created_at, updated_at)   -- migration 0023 adds id/created_at, drops the one-per-player key
cashouts (id, customer_id → users cascade, amount_cents, note, created_by, created_at, cleared_at, cleared_by)
  unique (customer_id) where cleared_at is null    -- one pending per player
```

Account deletion removes both and the tag image file.
