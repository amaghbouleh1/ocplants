-- Separate search title for journal posts, so a long headline can stay as the H1
-- while Google gets a title of about 60 characters.
ALTER TABLE posts ADD COLUMN seo_title TEXT;
