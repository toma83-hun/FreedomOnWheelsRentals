-- Optional date window for a fee (e.g. an event cleaning fee): it applies only when a booked night falls inside it.
ALTER TABLE fees ADD COLUMN starts_on date, ADD COLUMN ends_on date;
ALTER TABLE fees ADD CONSTRAINT fees_window_order CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on);
