-- Photo of a cover: cropped and reduced on the phone, stored in R2 (cover and thumbnail).
-- photo_type says which format the phone produced; photo_at (milliseconds) changes with every new
-- photo, so the address of the image changes too and caches never show an old one.
ALTER TABLE issue_version ADD COLUMN photo_type TEXT CHECK (photo_type IS NULL OR photo_type IN ('image/webp', 'image/jpeg'));
ALTER TABLE issue_version ADD COLUMN photo_at INTEGER;
