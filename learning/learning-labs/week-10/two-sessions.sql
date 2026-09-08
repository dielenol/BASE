-- Run only in ax_learning_workshop_race, in a psql session.
CREATE TABLE IF NOT EXISTS workshop_claims (id integer PRIMARY KEY, status text NOT NULL);
INSERT INTO workshop_claims VALUES (1, 'assigned') ON CONFLICT (id) DO UPDATE SET status='assigned';

-- Window A: execute these two statements, then keep the transaction open.
BEGIN;
UPDATE workshop_claims SET status='submitted' WHERE id=1 AND status='assigned' RETURNING id;
-- A displays id 1. Do not COMMIT yet.

-- Window B (a DIFFERENT psql connection):
-- BEGIN;
-- UPDATE workshop_claims SET status='submitted' WHERE id=1 AND status='assigned' RETURNING id;
-- B waits on A's row lock. This is expected, not a frozen terminal.

-- Window A: COMMIT;
-- Window B: observe 0 returned rows and UPDATE 0, then COMMIT;
-- Either window: SELECT * FROM workshop_claims;  -> 1 / submitted
-- Recovery: ROLLBACK in each still-open transaction, then run the first two setup statements again.
