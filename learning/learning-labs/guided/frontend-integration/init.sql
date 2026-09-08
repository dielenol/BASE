CREATE TABLE IF NOT EXISTS workshop_frontend_progress (
  user_id text NOT NULL,
  lesson_id text NOT NULL CHECK (lesson_id IN ('http', 'html')),
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  status text NOT NULL CHECK (status = 'completed'),
  version integer NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, lesson_id)
);
