# Stats API v1 — agent dashboard

Extends [agent-v1.md](agent-v1.md) (same auth, errors, agent-only access). Change this file
first, then api and admin.

## Decisions

- **Computed on read** from `messages` and `conversations`; nothing new is stored. One index
  (`messages (created_at)`, migration 0004) keeps period scans cheap.
- **Local calendar.** Periods follow the viewer's time zone (`tz`, IANA name, from the
  browser). Today starts at local midnight; the week starts on **Monday**; the month on the 1st.
- **Fair comparison.** Each period is compared with the previous one **up to the same elapsed
  time** (today 14:00 vs yesterday 00:00–14:00), never a partial period against a full one.
- **“Customers” = people who texted us**: distinct customers who sent at least one message in
  the period. “Team” = any message not sent by the conversation's customer.
- **First reply.** A *wait* starts with a customer message whose previous message in the
  conversation is not theirs (or none). It ends at the team's next message, whenever that is.
  The median is over waits that started in the period and have been answered.

## Endpoint

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/stats?tz=Asia/Kathmandu` | Agents only (403 otherwise). `tz` optional, default `UTC`; an unknown or invalid name → 422 `validation`. |

```ts
type StatsPeriod = {
  from: string;                // period start (RFC 3339, UTC)
  customers: number;           // distinct customers who sent a message
  previousCustomers: number;   // same, previous period up to the same elapsed time
  newCustomers: number;        // customers whose first message ever is in the period
  customerMessages: number;
  teamMessages: number;
  waits: number;               // waits that started in the period
  answered: number;            // … of which the team has answered
  medianFirstReplySeconds: number | null;   // null when none answered
};

type Stats = {
  timezone: string;            // the zone used
  generatedAt: string;
  today: StatsPeriod;
  week: StatsPeriod;
  month: StatsPeriod;
  totalCustomers: number;      // all time, conversations with at least one message
  waiting: {                   // right now
    conversations: number;     // whose latest message is the customer's
    oldestSince: string | null;// start of the longest current wait
  };
  daily: { date: string; customers: number; messages: number }[];
                               // last 30 local days incl. today, oldest first, zeros included;
                               // date = "YYYY-MM-DD"; messages = customer messages
  hourly: number[];            // 24 entries: customer messages by local hour, same 30 days
  agents: {                    // this week; every agent, most messages first
    id: string; name: string; avatarUrl: string | null;
    messages: number;          // messages sent
    conversations: number;     // distinct conversations replied in
  }[];
};
```

No realtime event: the dashboard refetches every 60 s while visible and on focus.
