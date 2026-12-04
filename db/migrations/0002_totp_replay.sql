-- Replay protection for two-step verification: remember the last accepted TOTP time-step per user.
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step bigint;
