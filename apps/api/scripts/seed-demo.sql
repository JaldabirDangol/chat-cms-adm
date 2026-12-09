-- TEST DATA (not for real production use): a demo team and demo customers with chats in every
-- state, so the inbox, unread counts, Unassigned, Cashout, payout tags and notes can be tried.
-- All rows use @demo.example.com emails. Safe to run again: existing demo users are skipped.
-- Run: make -C apps/api seed-demo        (or: psql "$DATABASE_URL" -f scripts/seed-demo.sql)
-- Remove: DELETE FROM users WHERE email LIKE '%@demo.example.com';  (cascades to their data)
-- Demo agents cannot sign in by themselves: team sign-in comes from AGENT_EMAILS / the password
-- login of the server. They only appear as names (assignee, "cleared by").

DO $$
DECLARE
    agent_ids uuid[] := '{}';
    a uuid;
    p record;
    uid uuid;
    cid uuid;
    mid uuid;
    last_customer uuid;
    n int;
    i int;
BEGIN
    FOR p IN SELECT * FROM (VALUES ('Demo Agent Nima', 'nima'), ('Demo Agent Sara', 'sara'), ('Demo Agent Dev', 'dev')) t(name, handle)
    LOOP
        SELECT id INTO a FROM users WHERE email = p.handle || '@demo.example.com';
        IF a IS NULL THEN
            INSERT INTO users (email, name, role) VALUES (p.handle || '@demo.example.com', p.name, 'agent') RETURNING id INTO a;
        END IF;
        agent_ids := agent_ids || a;
    END LOOP;

    -- state: unread = customer wrote last, team hasn't read; answered = team replied;
    --        closed = closed chat; fresh = unassigned unread
    FOR p IN SELECT * FROM (VALUES
        ('Aarav Sharma',   'aarav',   'unread',   0, 'web', 0,  'Aarav', NULL::bigint),
        ('Binita Karki',   'binita',  'unread',   0, 'app', 1,  NULL,    NULL),
        ('Chiran Thapa',   'chiran',  'fresh',    0, 'app', 2,  NULL,    NULL),
        ('Dipa Gurung',    'dipa',    'answered', 1, 'web', 3,  'Dips',  NULL),
        ('Eshan Rai',      'eshan',   'answered', 2, 'app', 5,  NULL,    NULL),
        ('Falguni Lama',   'falguni', 'closed',   0, 'web', 9,  NULL,    NULL),
        ('Gopal Magar',    'gopal',   'closed',   1, 'app', 14, 'Gopi',  NULL),
        ('Hema Tamang',    'hema',    'answered', 0, 'app', 1,  NULL,    4500),
        ('Ishan Shrestha', 'ishan',   'unread',   2, 'web', 0,  NULL,    12000),
        ('Jyoti Basnet',   'jyoti',   'answered', 1, 'app', 4,  NULL,    2500)
    ) AS t(name, handle, state, agent_ix, sent_from, days_ago, nickname, cashout)
    LOOP
        IF EXISTS (SELECT 1 FROM users WHERE email = p.handle || '@demo.example.com') THEN
            CONTINUE;
        END IF;
        INSERT INTO users (email, name, role, created_at)
        VALUES (p.handle || '@demo.example.com', p.name, 'customer', now() - make_interval(days => p.days_ago + 20))
        RETURNING id INTO uid;
        INSERT INTO conversations (customer_id, created_at)
        VALUES (uid, now() - make_interval(days => p.days_ago + 1)) RETURNING id INTO cid;

        INSERT INTO messages (conversation_id, sender_id, body, sent_from, created_at)
        VALUES (cid, uid, 'Hi, I need help with my account', p.sent_from, now() - make_interval(days => p.days_ago, hours => 3));
        INSERT INTO messages (conversation_id, sender_id, body, created_at)
        VALUES (cid, agent_ids[1 + p.agent_ix], 'Hello! Sure, tell me what you see on your screen.', now() - make_interval(days => p.days_ago, hours => 2));
        INSERT INTO messages (conversation_id, sender_id, body, sent_from, created_at)
        VALUES (cid, uid, 'I can''t find my last deposit', p.sent_from, now() - make_interval(days => p.days_ago, hours => 1))
        RETURNING id INTO mid;
        last_customer := mid;

        IF p.state IN ('answered', 'closed') THEN
            INSERT INTO messages (conversation_id, sender_id, body, created_at)
            VALUES (cid, agent_ids[1 + p.agent_ix], 'Found it, it is in your history now. Anything else?', now() - make_interval(days => p.days_ago))
            RETURNING id INTO mid;
        END IF;

        UPDATE conversations SET
            last_message_at = (SELECT max(created_at) FROM messages WHERE conversation_id = cid),
            assigned_agent_id = CASE WHEN p.state = 'fresh' THEN NULL ELSE agent_ids[1 + p.agent_ix] END,
            -- the customer has read everything; the team has read all except in unread/fresh chats
            customer_last_read_message_id = mid,
            agent_last_read_message_id = CASE WHEN p.state IN ('unread', 'fresh') THEN NULL ELSE mid END,
            status = CASE WHEN p.state = 'closed' THEN 'closed' ELSE 'open' END,
            closed_at = CASE WHEN p.state = 'closed' THEN now() - make_interval(days => p.days_ago) END,
            closed_by = CASE WHEN p.state = 'closed' THEN agent_ids[1 + p.agent_ix] END
        WHERE id = cid;

        IF p.nickname IS NOT NULL THEN
            INSERT INTO customer_notes (customer_id, nickname) VALUES (uid, p.nickname);
        END IF;
        -- a payout tag (text only) for the customers that have a cashout
        IF p.cashout IS NOT NULL THEN
            INSERT INTO payout_tags (customer_id, name) VALUES (uid, '$' || p.handle);
            INSERT INTO cashouts (customer_id, amount_cents, note, created_by)
            VALUES (uid, p.cashout, 'Demo cashout', agent_ids[1]);
        END IF;
    END LOOP;
END $$;

-- one cleared cashout in the history
INSERT INTO cashouts (customer_id, amount_cents, note, created_by, created_at, cleared_at, cleared_by)
SELECT u.id, 8000, 'Demo cashout (paid)', a.id, now() - interval '3 days', now() - interval '2 days', a.id
FROM users u, users a
WHERE u.email = 'dipa@demo.example.com' AND a.email = 'nima@demo.example.com'
  AND NOT EXISTS (SELECT 1 FROM cashouts c WHERE c.customer_id = u.id);

SELECT count(*) FILTER (WHERE role = 'customer') AS demo_customers,
       count(*) FILTER (WHERE role = 'agent') AS demo_agents
FROM users WHERE email LIKE '%@demo.example.com';
