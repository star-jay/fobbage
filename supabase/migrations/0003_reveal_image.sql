-- A second optional picture per question, shown with the real answer at the reveal.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS reveal_image_url VARCHAR(500);
