-- Owner-set price for one night of one RV, edited from the admin calendar. It takes precedence over the base, weekend,
-- seasonal, holiday and event rates for that night. Deleting the row resets the night to the general pricing rules.
-- Existing bookings are unaffected: each booking stores the quote and total the guest accepted.
CREATE TABLE nightly_prices (
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  night       date NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0 AND price_cents <= 10000000),
  note        text,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vehicle_id, night)
);

-- Perceptual hash of each vehicle photo (hex), so a bulk upload skips pictures that are already in the gallery.
ALTER TABLE vehicle_photos ADD COLUMN phash text;

-- Full-resolution copy of an uploaded photo (re-encoded, location metadata removed), kept in private storage and never
-- served. The public site uses the optimized WebP copies; this is the owner's high-resolution archive.
ALTER TABLE media ADD COLUMN original_key text;
