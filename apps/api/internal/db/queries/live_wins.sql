-- Live wins banner (docs/api/live-wins-v1.md).

-- name: LiveWinsBannerEnabled :one
SELECT live_wins_banner FROM app_settings WHERE id;

-- name: ListLiveWins :many
SELECT w.id, w.player, w.game, w.amount, w.created_at, w.created_by, u.name AS created_by_name,
       c.avatar_url AS customer_avatar_url
FROM live_wins w
LEFT JOIN users u ON u.id = w.created_by
LEFT JOIN users c ON c.id = w.customer_id AND c.role = 'customer'
ORDER BY w.created_at DESC, w.id DESC
LIMIT sqlc.arg(row_limit);

-- name: CreateLiveWin :one
INSERT INTO live_wins (player, game, amount, created_by, customer_id)
VALUES (sqlc.arg(player), sqlc.arg(game), sqlc.arg(amount), sqlc.arg(created_by), sqlc.narg(customer_id))
RETURNING id, created_at;

-- name: GetLiveWinCustomer :one
SELECT avatar_url FROM users WHERE id = $1 AND role = 'customer';

-- name: CustomerInLiveWins :one
-- Whether the customer is linked to one of the wins currently shown to customers.
SELECT (EXISTS (
    SELECT 1 FROM (SELECT customer_id FROM live_wins
                   ORDER BY created_at DESC, id DESC LIMIT sqlc.arg(row_limit)) w
    WHERE w.customer_id = sqlc.arg(customer_id)::uuid
) AND EXISTS (SELECT 1 FROM app_settings WHERE id AND live_wins_banner))::boolean AS shown;

-- name: DeleteLiveWin :execrows
DELETE FROM live_wins WHERE id = sqlc.arg(id);
