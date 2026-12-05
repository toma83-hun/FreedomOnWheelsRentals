-- Ratings from more than one marketplace, and guest reviews quoted from them (always shown with their source,
-- never as reviews left on this website). Reviewer photos are not stored.
ALTER TABLE vehicles RENAME COLUMN marketplace_rating TO marketplace_ratings;
UPDATE vehicles SET marketplace_ratings = jsonb_build_array(marketplace_ratings) WHERE jsonb_typeof(marketplace_ratings) = 'object';
UPDATE vehicles SET marketplace_ratings = '[]'::jsonb WHERE marketplace_ratings IS NULL;
ALTER TABLE vehicles ALTER COLUMN marketplace_ratings SET DEFAULT '[]'::jsonb, ALTER COLUMN marketplace_ratings SET NOT NULL;
-- [{ "source": "RVshare", "author": "Elliot L.", "date": "2026-08-11", "rating": 5, "text": "…" }]
ALTER TABLE vehicles ADD COLUMN marketplace_reviews jsonb NOT NULL DEFAULT '[]'::jsonb;
