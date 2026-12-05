-- Contact / quote requests can carry the RV and preferred dates (or "flexible"), and a per-form token that makes
-- an accidental double submit a no-op. An inquiry never reserves dates: it creates no booking and no occupancy.
ALTER TABLE inquiries
  ADD COLUMN start_date date,
  ADD COLUMN end_date date,
  ADD COLUMN flexible_dates boolean NOT NULL DEFAULT false,
  ADD COLUMN submission_token text,
  ADD CONSTRAINT inquiries_dates_check CHECK (end_date IS NULL OR start_date IS NULL OR end_date > start_date);
CREATE UNIQUE INDEX inquiries_submission_token ON inquiries(submission_token) WHERE submission_token IS NOT NULL;
