-- Spam / test flag for contact-form messages (NULL = real inquiry). Filtered ones send no alert or ad conversion.
ALTER TABLE inquiries ADD COLUMN spam TEXT;
