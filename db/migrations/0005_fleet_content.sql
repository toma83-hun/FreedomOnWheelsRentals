-- Marketplace rating shown with attribution (plain text, no link). NULL = not shown.
-- { "source": "Outdoorsy", "score": 4.95, "count": 20, "asOf": "2026-12-05" }
ALTER TABLE vehicles ADD COLUMN marketplace_rating jsonb;

-- Which committed content files (content/fleet/…, content/business/…) have been applied, so a deploy applies each
-- version once and never overwrites edits the owner made in the dashboard afterwards.
CREATE TABLE content_imports (
  key         text PRIMARY KEY,
  hash        text NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
