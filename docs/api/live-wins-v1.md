# Live wins API v1 — winners banner

Agents post recent wins ("who won how much on which game"); the website shows them in a
scrolling banner when the team turns it on. Same conventions as [chat-v1.md](chat-v1.md)
(errors, CSRF). Change this file first, then api, admin and web.

## Decisions (owner's request 2026-12-06)

- **Entered by agents, by hand**: nothing is generated or imported. Each win is
  player + game + amount, all free text (the team writes the name as it should appear, e.g. a
  nickname or "R***a", and the amount with its currency, e.g. "Rs 5,000").
- **Player search**: the inbox's Player field suggests customer names as the agent types
  (`GET /api/agent/customers?q=`, [agent-v1.md](agent-v1.md)); any other name can still be
  typed.
- **Player's picture** (owner's request 2026-12-07): a win added for a customer **picked** from
  the suggestions also stores who it is (`customerId`), and the customer app shows that customer's
  current profile picture. A name typed by hand has no link, so masked names ("R***a") never
  show a face. Pictures are sent only to **signed-in** people; signed-out callers (the website
  strip) always get `avatarUrl: null`. Deleting the account removes the link, not the win.
- **Game search**: the Game field suggests the website's games (names from Mino, read by
  an admin server function with the read-only token, see [../DECISIONS.md](../DECISIONS.md)),
  then games already used in wins. Any other game can still be typed.
- **On/off switch** in Settings, team-wide, **off by default**. Off: the public endpoint
  returns no wins and the website shows nothing. On but no wins: nothing is shown either.
- The website shows the **20 newest** wins. Agents see up to 100 newest in the inbox (**Live**
  page) and can delete any of them (permanent). No editing: delete and add again.
- **Customer app** (owner's request 2026-12-07): the same wins as a **list**, not a strip: a
  "Live wins" choice next to Rules and Games, with the player's picture or first letter. Same switch; hidden while off or empty.
- **Who**: any agent (no admin roles yet, phase 5). Who added each win is stored for agents
  and never sent to the website.

## Types

```ts
type LiveWin = {
  id: string;
  player: string;   // 1–40 characters; spaces and line breaks collapse to one space
  game: string;     // 1–60 characters, same cleaning
  amount: string;   // 1–30 characters, same cleaning
  createdAt: string;
  avatarUrl: string | null; // the linked customer's picture; null when signed out or not linked
};
type AgentLiveWin = LiveWin & { createdBy: { id: string; name: string } | null };

// Settings (settings-v1.md) gains:
type Settings = { /* … */ liveWinsBanner: boolean };
```

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/live-wins` | **Public.** `{ enabled: boolean, wins: LiveWin[] }`, newest first, at most 20. `avatarUrl` only with a session. `wins` is `[]` when disabled. `Cache-Control: no-store`. |
| GET | `/api/agent/live-wins` | Agents. `{ wins: AgentLiveWin[] }`, newest first, at most 100. |
| POST | `/api/agent/live-wins` | Agents. `{ player, game, amount, customerId?: string \| null }` → 201 `{ win: AgentLiveWin }`. Blank or too long (after cleaning), or `customerId` not a customer → 422. |
| POST | `/api/agent/live-wins/{id}/delete` | Agents. → 204. 404 if unknown. |
| POST | `/api/agent/settings/live-wins-banner` | Agents. `{ enabled: boolean }` → `{ settings }` ([settings-v1.md](settings-v1.md)). |

Customers get 403 on agent endpoints, signed-out callers 401.

## Database — migration 0013

```
app_settings.live_wins_banner boolean not null default false
live_wins (id uuid pk, player text 1–40, game text 1–60, amount text 1–30,
           created_at timestamptz default now(),
           created_by uuid null → users ON DELETE SET NULL)
index on (created_at desc)
```

Migration 0019: `live_wins.customer_id uuid null → users ON DELETE SET NULL`.
