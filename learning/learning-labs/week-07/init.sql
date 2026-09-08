CREATE TABLE IF NOT EXISTS workshop_progress (
  user_id text NOT NULL,
  lesson_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('started', 'completed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
