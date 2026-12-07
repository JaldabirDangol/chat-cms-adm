-- DEV ONLY: fake customers who haven't written for a while, to try Quiet players and
-- outreach (docs/api/outreach-v1.md). Safe to run again: existing seed users are skipped.
-- Run: make -C apps/api seed-quiet   (uses DATABASE_URL from apps/api/.env)
-- Remove: DELETE FROM users WHERE email LIKE '%@quiet.example.com';  (cascades to their chats)

DO $$
DECLARE
    p record;
    uid uuid;
    cid uuid;
    mid uuid;
    i int;
BEGIN
    FOR p IN SELECT * FROM (VALUES
        ('Asha Gurung',     'asha@quiet.example.com',     3,  'web', NULL),
        ('Bikash Thapa',    'bikash@quiet.example.com',   9,  'app', NULL),
        ('Sita Rai',        'sita@quiet.example.com',     16, 'web', NULL),
        ('Ramesh Shrestha', 'ramesh@quiet.example.com',   21, 'app', 'Ramu'),
        ('Kiran Tamang',    'kiran@quiet.example.com',    34, 'web', NULL),
        ('Maya Lama',       'maya@quiet.example.com',     48, 'app', NULL),
        ('Suman Karki',     'suman@quiet.example.com',    70, 'web', NULL),
        ('Anita Magar',     'anita@quiet.example.com',    95, 'web', NULL)
    ) AS t(name, email, days, sent_from, nickname)
    LOOP
        IF EXISTS (SELECT 1 FROM users WHERE email = p.email) THEN
            CONTINUE;
        END IF;
        INSERT INTO users (email, name, role, created_at)
        VALUES (p.email, p.name, 'customer', now() - make_interval(days => p.days + 30))
        RETURNING id INTO uid;
        INSERT INTO conversations (customer_id, created_at)
        VALUES (uid, now() - make_interval(days => p.days + 30))
        RETURNING id INTO cid;
        -- Three messages, the last one p.days ago.
        FOR i IN REVERSE 2..0 LOOP
            INSERT INTO messages (conversation_id, sender_id, body, sent_from, created_at)
            VALUES (cid, uid,
                    (ARRAY['Hi, I need help with my account', 'Thanks, it works now', 'See you next time'])[3 - i],
                    p.sent_from,
                    now() - make_interval(days => p.days, hours => i * 2))
            RETURNING id INTO mid;
        END LOOP;
        -- Last message already read by the team, so the inbox doesn't fill with unread chats.
        UPDATE conversations
        SET last_message_at = now() - make_interval(days => p.days),
            agent_last_read_message_id = mid,
            customer_last_read_message_id = mid
        WHERE id = cid;
        IF p.nickname IS NOT NULL THEN
            INSERT INTO customer_notes (customer_id, nickname) VALUES (uid, p.nickname);
        END IF;
    END LOOP;
END $$;

SELECT u.name, u.email,
       (now()::date - max(m.created_at)::date) AS days_quiet
FROM users u JOIN messages m ON m.sender_id = u.id
WHERE u.email LIKE '%@quiet.example.com'
GROUP BY u.id ORDER BY days_quiet;
