-- Pet fees are charged per pet, so a booking records how many pets come along (pets stays true when pet_count > 0).
ALTER TABLE bookings ADD COLUMN pet_count integer NOT NULL DEFAULT 0 CHECK (pet_count BETWEEN 0 AND 10);
UPDATE bookings SET pet_count = 1 WHERE pets;
