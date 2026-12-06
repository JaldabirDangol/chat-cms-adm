-- Account deletion (docs/api/profile-v1.md).

-- name: LockCustomerForDeletion :one
SELECT id, avatar_file_id FROM users WHERE id = $1 AND role = 'customer' FOR UPDATE;

-- name: ListUserSessionIDs :many
SELECT id FROM sessions WHERE user_id = $1;

-- name: ListCustomerAttachmentIDs :many
-- Every file of the customer's conversation (both sides) and their unsent uploads.
SELECT a.id FROM attachments a
WHERE a.uploader_id = sqlc.arg(customer_id)
   OR a.message_id IN (SELECT m.id FROM messages m JOIN conversations c ON c.id = m.conversation_id
                       WHERE c.customer_id = sqlc.arg(customer_id));

-- name: DeleteCustomerConversation :many
-- Messages and their attachments go with it (ON DELETE CASCADE).
DELETE FROM conversations WHERE customer_id = $1 RETURNING id;

-- name: DeleteUploadsBy :exec
DELETE FROM attachments WHERE uploader_id = $1;

-- name: DeleteUser :exec
-- Sessions, notes, gallery visibility rows and handoff codes go with it (ON DELETE CASCADE).
DELETE FROM users WHERE id = $1;
