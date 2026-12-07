-- Website visitors (docs/api/visitors-v1.md). Periods are [from_at, to_at).

-- name: InsertPageView :exec
INSERT INTO page_views (visitor_id, path, referrer, country, device, browser, os)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: DeletePageViewsBefore :execrows
DELETE FROM page_views WHERE created_at < sqlc.arg(before);

-- name: VisitorTotals :one
SELECT count(DISTINCT v.visitor_id)::int AS visitors,
       count(*)::int AS page_views,
       (count(DISTINCT v.visitor_id) FILTER (WHERE NOT EXISTS (
           SELECT 1 FROM page_views p
           WHERE p.visitor_id = v.visitor_id AND p.created_at < sqlc.arg(from_at))))::int AS new_visitors
FROM page_views v
WHERE v.created_at >= sqlc.arg(from_at) AND v.created_at < sqlc.arg(to_at);

-- name: CountVisitors :one
SELECT count(DISTINCT visitor_id)::int FROM page_views
WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at);

-- name: VisitorsDaily :many
-- Per local day, as an index into day_starts (from 1; days without visits are absent). The
-- caller computes the midnights: PostgreSQL images lack old zone names that browsers still
-- report, such as Asia/Katmandu.
SELECT width_bucket(created_at, sqlc.arg(day_starts)::timestamptz[])::int AS day,
       count(DISTINCT visitor_id)::int AS visitors,
       count(*)::int AS page_views
FROM page_views
WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at)
GROUP BY 1;

-- name: VisitorProfiles :many
-- Each visitor once, as of their latest view in the period.
WITH latest AS (
    SELECT DISTINCT ON (visitor_id) country, device, browser, os
    FROM page_views
    WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at)
    ORDER BY visitor_id, created_at DESC, id DESC
)
SELECT country, device, browser, os, count(*)::int AS visitors
FROM latest
GROUP BY country, device, browser, os;

-- name: VisitorSources :many
-- Where each visitor came from: the referrer of their first view in the period.
WITH first_view AS (
    SELECT DISTINCT ON (visitor_id) referrer
    FROM page_views
    WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at)
    ORDER BY visitor_id, created_at, id
)
SELECT referrer, count(*)::int AS visitors
FROM first_view
GROUP BY referrer
ORDER BY visitors DESC, referrer NULLS FIRST
LIMIT sqlc.arg(row_limit);

-- name: VisitorPages :many
SELECT path, count(DISTINCT visitor_id)::int AS visitors, count(*)::int AS views
FROM page_views
WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at)
GROUP BY path
ORDER BY visitors DESC, views DESC, path
LIMIT sqlc.arg(row_limit);

-- name: TextingClients :one
-- What customers text from. Agents' messages are left out.
WITH per_customer AS (
    SELECT m.sender_id,
           count(*) FILTER (WHERE m.sent_from = 'web') AS web,
           count(*) FILTER (WHERE m.sent_from = 'app') AS app,
           count(*) FILTER (WHERE m.sent_from IS NULL) AS unknown
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id AND m.sender_id = c.customer_id
    WHERE m.created_at >= sqlc.arg(from_at) AND m.created_at < sqlc.arg(to_at)
    GROUP BY m.sender_id
)
SELECT count(*) FILTER (WHERE web > 0)::int AS web_customers,
       coalesce(sum(web), 0)::int AS web_messages,
       count(*) FILTER (WHERE app > 0)::int AS app_customers,
       coalesce(sum(app), 0)::int AS app_messages,
       count(*) FILTER (WHERE web > 0 AND app > 0)::int AS both_customers,
       coalesce(sum(unknown), 0)::int AS unknown_messages
FROM per_customer;
