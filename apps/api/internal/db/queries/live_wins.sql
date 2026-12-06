-- Live wins banner (docs/api/live-wins-v1.md).

-- name: LiveWinsBannerEnabled :one
SELECT live_wins_banner FROM app_settings WHERE id;

-- name: ListLiveWins :many
SELECT w.id, w.player, w.game, w.amount, w.created_at, w.created_by, u.name AS created_by_name
FROM live_wins w
LEFT JOIN users u ON u.id = w.created_by
ORDER BY w.created_at DESC, w.id DESC
LIMIT sqlc.arg(row_limit);

-- name: CreateLiveWin :one
INSERT INTO live_wins (player, game, amount, created_by)
VALUES (sqlc.arg(player), sqlc.arg(game), sqlc.arg(amount), sqlc.arg(created_by))
RETURNING id, created_at;

-- name: DeleteLiveWin :execrows
DELETE FROM live_wins WHERE id = sqlc.arg(id);
