-- FreedomOnWheels Rentals — initial schema
-- Money is stored in integer US cents. Rental dates are calendar DATEs (America/Los_Angeles business days).
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Settings (single-row key/value JSON) ----------
CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Users / auth ----------
CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL,
  name             text NOT NULL,
  phone            text,
  password_hash    text,
  role             text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin','vehicle_owner')),
  totp_secret      text,           -- encrypted at rest (AES-256-GCM, see src/lib/crypto.ts)
  totp_enabled     boolean NOT NULL DEFAULT false,
  marketing_consent boolean NOT NULL DEFAULT false,
  marketing_consent_at timestamptz,
  notes            text,           -- owner-private notes
  failed_logins    integer NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  deleted_at       timestamptz,    -- anonymised (GDPR/CCPA style deletion)
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE sessions (
  id            text PRIMARY KEY,               -- sha256(token) hex; raw token only lives in the cookie
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_passed    boolean NOT NULL DEFAULT false,
  ip            text,
  user_agent    text,
  expires_at    timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE password_resets (
  id          text PRIMARY KEY,                 -- sha256(token)
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

CREATE TABLE rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL
);

-- ---------- Vehicle owners (future third-party fleet) ----------
CREATE TABLE vehicle_owners (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text NOT NULL,
  email              text,
  phone              text,
  user_id            uuid REFERENCES users(id),   -- future owner portal login
  is_business        boolean NOT NULL DEFAULT false, -- true = FreedomOnWheels itself
  -- Share of net rental revenue paid to the vehicle owner, in basis points (6000 = 60%). Never hardcoded.
  owner_share_bps    integer NOT NULL DEFAULT 10000 CHECK (owner_share_bps BETWEEN 0 AND 10000),
  payout_notes       text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- ---------- Fleet ----------
CREATE TABLE vehicles (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               text NOT NULL UNIQUE,
  name               text NOT NULL,
  year               integer,
  make               text,
  model              text,
  vehicle_class      text,                    -- e.g. "Class A motorhome"
  length_ft          numeric(5,1),
  sleeps             integer,
  seatbelts          integer,
  tagline            text,
  description        text NOT NULL DEFAULT '',  -- markdown
  specs              jsonb NOT NULL DEFAULT '{}'::jsonb,   -- { "Fresh water tank": "100 gal", ... }
  amenities          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- ["Starlink internet", ...]
  included_equipment jsonb NOT NULL DEFAULT '[]'::jsonb,
  rules              jsonb NOT NULL DEFAULT '{}'::jsonb,   -- { petsAllowed, smokingAllowed, festivalsAllowed, minDriverAge }
  is_active          boolean NOT NULL DEFAULT false,      -- visible & bookable on public site
  data_verified      boolean NOT NULL DEFAULT false,      -- owner confirmed the listing data
  owner_id           uuid REFERENCES vehicle_owners(id),
  sort_order         integer NOT NULL DEFAULT 0,
  -- Pricing base config
  base_nightly_cents integer NOT NULL DEFAULT 0 CHECK (base_nightly_cents >= 0),
  weekend_nightly_cents integer CHECK (weekend_nightly_cents >= 0),  -- Fri & Sat nights; null = same as base
  min_nights         integer NOT NULL DEFAULT 2 CHECK (min_nights >= 1),
  max_nights         integer,
  turnaround_days    integer NOT NULL DEFAULT 0 CHECK (turnaround_days >= 0), -- prep buffer after return
  included_miles_per_night integer,           -- null = unlimited
  extra_mile_cents   integer NOT NULL DEFAULT 0,
  generator_hours_per_night integer,          -- null = unlimited
  extra_generator_hour_cents integer NOT NULL DEFAULT 0,
  security_deposit_cents integer NOT NULL DEFAULT 0,
  seo_title          text,
  seo_description    text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vehicle_photos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  media_id     uuid NOT NULL,
  category     text NOT NULL DEFAULT 'exterior' CHECK (category IN ('exterior','interior','amenity','other')),
  alt          text NOT NULL,
  sort_order   integer NOT NULL DEFAULT 0
);

-- ---------- Pricing rules ----------
CREATE TABLE rate_rules (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid REFERENCES vehicles(id) ON DELETE CASCADE,  -- null = all vehicles
  name           text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('season','event','holiday')),
  start_date     date NOT NULL,
  end_date       date NOT NULL,           -- inclusive: nights starting on this date are covered
  nightly_cents  integer CHECK (nightly_cents >= 0),
  weekend_nightly_cents integer CHECK (weekend_nightly_cents >= 0),
  min_nights     integer,
  priority       integer NOT NULL DEFAULT 0, -- higher wins; events/holidays should outrank seasons
  is_active      boolean NOT NULL DEFAULT true,
  CHECK (end_date >= start_date)
);

CREATE TABLE fees (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid REFERENCES vehicles(id) ON DELETE CASCADE,
  code           text NOT NULL,             -- cleaning, preparation, pet, delivery, ...
  name           text NOT NULL,
  description    text,
  calc           text NOT NULL CHECK (calc IN ('flat','per_night','per_mile','percent')),
  amount_cents   integer NOT NULL DEFAULT 0, -- for percent: basis points
  applies        text NOT NULL DEFAULT 'always' CHECK (applies IN ('always','pets','delivery','optional')),
  taxable        boolean NOT NULL DEFAULT true,
  is_active      boolean NOT NULL DEFAULT true,
  sort_order     integer NOT NULL DEFAULT 0
);

CREATE TABLE extras (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid REFERENCES vehicles(id) ON DELETE CASCADE,
  name           text NOT NULL,
  description    text,
  calc           text NOT NULL CHECK (calc IN ('flat','per_night','per_unit')),
  amount_cents   integer NOT NULL,
  max_qty        integer NOT NULL DEFAULT 1,
  taxable        boolean NOT NULL DEFAULT true,
  is_active      boolean NOT NULL DEFAULT true,
  sort_order     integer NOT NULL DEFAULT 0
);

CREATE TABLE taxes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  rate_bps   integer NOT NULL CHECK (rate_bps >= 0),   -- 775 = 7.75%
  is_active  boolean NOT NULL DEFAULT false
);

CREATE TABLE promo_codes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL,
  description      text,
  kind             text NOT NULL CHECK (kind IN ('percent','fixed')),
  amount           integer NOT NULL,          -- bps or cents
  min_nights       integer,
  valid_from       date,
  valid_to         date,
  max_redemptions  integer,
  redemptions      integer NOT NULL DEFAULT 0,
  vehicle_id       uuid REFERENCES vehicles(id) ON DELETE CASCADE,
  is_active        boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX promo_code_unique ON promo_codes (upper(code));

-- ---------- Bookings ----------
CREATE TABLE bookings (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref                text NOT NULL UNIQUE,              -- human friendly e.g. FOW-7KQ2M
  vehicle_id         uuid NOT NULL REFERENCES vehicles(id),
  customer_id        uuid REFERENCES users(id),
  source             text NOT NULL DEFAULT 'direct' CHECK (source IN ('direct','phone','outdoorsy','rvshare','referral','repeat','other')),
  status             text NOT NULL CHECK (status IN
                       ('requested','approved','confirmed','in_progress','completed','declined','cancelled','expired')),
  start_date         date NOT NULL,      -- pickup
  end_date           date NOT NULL,      -- return
  pickup_time        text,
  return_time        text,
  guests             integer,
  pets               boolean NOT NULL DEFAULT false,
  delivery_requested boolean NOT NULL DEFAULT false,
  delivery_address   text,
  delivery_miles     integer,
  customer_message   text,
  internal_notes     text,
  quote              jsonb NOT NULL,      -- frozen itemised quote at time of request
  total_cents        integer NOT NULL,
  deposit_cents      integer NOT NULL DEFAULT 0,          -- security deposit (separate from rental total)
  reservation_payment_cents integer NOT NULL,              -- due at confirmation
  balance_due_date   date,
  promo_code_id      uuid REFERENCES promo_codes(id),
  hold_expires_at    timestamptz,
  payment_due_at     timestamptz,
  external_ref       text,              -- manual entries from other channels
  cancelled_at       timestamptz,
  cancellation_reason text,
  approved_at        timestamptz,
  confirmed_at       timestamptz,
  start_odometer     integer,
  end_odometer       integer,
  start_generator_hours numeric(8,1),
  end_generator_hours numeric(8,1),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date > start_date)
);
CREATE INDEX bookings_vehicle_dates ON bookings(vehicle_id, start_date, end_date);
CREATE INDEX bookings_customer ON bookings(customer_id);
CREATE INDEX bookings_status ON bookings(status);

-- Unified occupancy ledger. EVERY reason a vehicle is unavailable lives here, so a single
-- exclusion constraint guarantees no two active entries overlap for the same vehicle —
-- regardless of application bugs or concurrent requests.
CREATE TABLE occupancy (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  period       daterange NOT NULL,                 -- [start, end) half-open; end includes turnaround buffer
  kind         text NOT NULL CHECK (kind IN ('hold','confirmed','blocked','maintenance','external')),
  booking_id   uuid REFERENCES bookings(id) ON DELETE CASCADE,
  label        text,
  expires_at   timestamptz,                         -- holds only
  active       boolean NOT NULL DEFAULT true,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT isempty(period)),
  CHECK (kind <> 'hold' OR expires_at IS NOT NULL),
  CONSTRAINT occupancy_no_overlap EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (active)
);
CREATE INDEX occupancy_vehicle ON occupancy(vehicle_id) WHERE active;
CREATE UNIQUE INDEX occupancy_one_active_per_booking ON occupancy(booking_id) WHERE active AND booking_id IS NOT NULL;

CREATE TABLE booking_events (
  id          bigserial PRIMARY KEY,
  booking_id  uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type        text NOT NULL,
  message     text,
  actor_id    uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Payments ----------
CREATE TABLE payments (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id            uuid NOT NULL REFERENCES bookings(id),
  purpose               text NOT NULL CHECK (purpose IN ('reservation','balance','full','deposit_hold','deposit_charge','damage','extra_charge','manual')),
  provider              text NOT NULL CHECK (provider IN ('stripe','simulated','cash','check','zelle','other')),
  status                text NOT NULL CHECK (status IN ('pending','authorized','succeeded','failed','cancelled','refunded','partially_refunded','expired')),
  amount_cents          integer NOT NULL CHECK (amount_cents > 0),
  refunded_cents        integer NOT NULL DEFAULT 0,
  captured_cents        integer,
  currency              text NOT NULL DEFAULT 'usd',
  checkout_session_id   text UNIQUE,
  payment_intent_id     text UNIQUE,
  checkout_url          text,
  checkout_expires_at   timestamptz,
  idempotency_key       text NOT NULL UNIQUE,
  authorization_expires_at timestamptz,
  note                  text,
  created_by            uuid REFERENCES users(id),
  paid_at               timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_booking ON payments(booking_id);
-- At most one in-flight (pending) checkout per booking+purpose: prevents duplicate payments.
CREATE UNIQUE INDEX payments_one_pending ON payments(booking_id, purpose) WHERE status = 'pending';

CREATE TABLE refunds (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id       uuid NOT NULL REFERENCES payments(id),
  amount_cents     integer NOT NULL CHECK (amount_cents > 0),
  reason           text,
  provider_refund_id text UNIQUE,
  status           text NOT NULL CHECK (status IN ('pending','succeeded','failed')),
  created_by       uuid REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE webhook_events (
  id           text PRIMARY KEY,                  -- provider event id (idempotency)
  provider     text NOT NULL,
  type         text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Agreements ----------
CREATE TABLE agreement_templates (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  version      integer NOT NULL,
  body         text NOT NULL,          -- markdown with {{placeholders}}
  status       text NOT NULL CHECK (status IN ('draft','approved','retired')),
  change_note  text,
  created_by   uuid REFERENCES users(id),
  approved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, version)
);

CREATE TABLE agreements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES bookings(id),
  template_id    uuid NOT NULL REFERENCES agreement_templates(id),
  rendered_body  text NOT NULL,          -- immutable snapshot of what was signed
  body_sha256    text NOT NULL,
  status         text NOT NULL CHECK (status IN ('pending','signed','void')),
  signer_name    text,
  signer_email   text,
  signature_image text,                  -- PNG data URL of drawn signature
  signed_at      timestamptz,
  signer_ip      text,
  signer_user_agent text,
  esign_consent  boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX agreements_one_open ON agreements(booking_id) WHERE status IN ('pending','signed');

-- ---------- Files ----------
CREATE TABLE media (               -- PUBLIC images (website/fleet). Safe to cache.
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename    text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  mime        text NOT NULL,
  width       integer,
  height      integer,
  bytes       integer NOT NULL,
  alt         text NOT NULL DEFAULT '',
  credit      text,                 -- photographer / owner authorisation note
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (           -- PRIVATE customer files. Never cached, never public.
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id   uuid REFERENCES bookings(id) ON DELETE SET NULL,
  kind         text NOT NULL CHECK (kind IN ('drivers_license','insurance','other')),
  filename     text NOT NULL,
  storage_key  text NOT NULL UNIQUE,
  mime         text NOT NULL,
  bytes        integer NOT NULL,
  sha256       text NOT NULL,
  status       text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected')),
  review_note  text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------- CMS ----------
CREATE TABLE content_blocks (      -- editable page copy, keyed e.g. "home.hero.title"
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type            text NOT NULL CHECK (type IN ('guide','blog')),
  slug            text NOT NULL UNIQUE,
  title           text NOT NULL,
  excerpt         text NOT NULL DEFAULT '',
  body            text NOT NULL DEFAULT '',     -- markdown
  cover_media_id  uuid REFERENCES media(id),
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  seo_title       text,
  seo_description text,
  reviewed_note   text,                         -- fact-check / owner review note
  published_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE faqs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category   text NOT NULL DEFAULT 'General',
  question   text NOT NULL,
  answer     text NOT NULL,
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE testimonials (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name   text NOT NULL,              -- as approved by the reviewer, e.g. "Sarah M."
  location      text,
  rating        integer CHECK (rating BETWEEN 1 AND 5),
  body          text NOT NULL,
  source        text NOT NULL,              -- "Direct booking", "Outdoorsy review (imported with permission)"
  trip_date     date,
  vehicle_id    uuid REFERENCES vehicles(id),
  permission_confirmed boolean NOT NULL DEFAULT false,  -- must be true to publish
  is_published  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_published OR permission_confirmed)
);

CREATE TABLE seo_overrides (
  path         text PRIMARY KEY,
  title        text,
  description  text,
  noindex      boolean NOT NULL DEFAULT false
);

CREATE TABLE redirects (
  from_path    text PRIMARY KEY,
  to_path      text NOT NULL,
  permanent    boolean NOT NULL DEFAULT true
);

-- ---------- Communication ----------
CREATE TABLE inquiries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  email       text NOT NULL,
  phone       text,
  message     text NOT NULL,
  vehicle_id  uuid REFERENCES vehicles(id),
  user_id     uuid REFERENCES users(id),
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new','replied','closed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (       -- outbox + communication history
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel      text NOT NULL CHECK (channel IN ('email','push','in_app')),
  audience     text NOT NULL CHECK (audience IN ('owner','customer')),
  user_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  booking_id   uuid REFERENCES bookings(id) ON DELETE SET NULL,
  to_address   text,
  subject      text NOT NULL,
  body         text NOT NULL,
  url          text,
  status       text NOT NULL CHECK (status IN ('queued','sent','failed','skipped')),
  error        text,
  dedupe_key   text UNIQUE,         -- e.g. "pickup-reminder:<booking>" so reminders are sent once
  read_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id);

CREATE TABLE push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Finance ----------
CREATE TABLE expenses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   uuid REFERENCES vehicles(id),   -- null = business-wide
  category     text NOT NULL,
  description  text,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  incurred_on  date NOT NULL,
  recurring    text CHECK (recurring IN ('monthly','yearly')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE owner_payouts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES vehicle_owners(id),
  period_start  date NOT NULL,
  period_end    date NOT NULL,
  amount_cents  integer NOT NULL,
  status        text NOT NULL CHECK (status IN ('draft','paid')),
  paid_at       timestamptz,
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- Analytics (first-party, cookieless) ----------
CREATE TABLE analytics_events (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL,             -- pageview, rv_view, quote, request_submitted, checkout_started, payment_completed
  path        text NOT NULL,
  referrer_host text,
  source      text,                      -- organic_search | social | direct | referral | email | utm:<source>
  visitor_hash text NOT NULL,            -- sha256(daily_salt + ip + ua) — rotates daily, not reversible
  device      text,
  vehicle_id  uuid,
  booking_id  uuid,
  value_cents integer,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analytics_created ON analytics_events(created_at);
CREATE INDEX analytics_name_created ON analytics_events(name, created_at);

-- ---------- Audit ----------
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  entity      text,
  entity_id   text,
  details     jsonb,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created ON audit_logs(created_at);
