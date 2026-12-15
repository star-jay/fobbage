-- Bluffs and correct answers may be up to 400 characters (was 80/120).
ALTER TABLE questions ALTER COLUMN correct_answer TYPE VARCHAR(400);
ALTER TABLE bluffs ALTER COLUMN text_key TYPE VARCHAR(400);
ALTER TABLE answers ALTER COLUMN text_key TYPE VARCHAR(400);
