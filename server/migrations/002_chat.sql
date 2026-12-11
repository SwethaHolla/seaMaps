ALTER TABLE ports ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';

UPDATE ports SET timezone = CASE name
  WHEN 'Rotterdam' THEN 'Europe/Amsterdam'
  WHEN 'Singapore' THEN 'Asia/Singapore'
  WHEN 'Hamburg' THEN 'Europe/Berlin'
  WHEN 'Antwerp' THEN 'Europe/Brussels'
  WHEN 'Shanghai' THEN 'Asia/Shanghai'
  WHEN 'Jebel Ali' THEN 'Asia/Dubai'
  WHEN 'Los Angeles' THEN 'America/Los_Angeles'
  WHEN 'Piraeus' THEN 'Europe/Athens'
  WHEN 'Mumbai' THEN 'Asia/Kolkata'
  WHEN 'Santos' THEN 'America/Sao_Paulo'
  ELSE timezone
END
WHERE name IN (
  'Rotterdam', 'Singapore', 'Hamburg', 'Antwerp', 'Shanghai',
  'Jebel Ali', 'Los Angeles', 'Piraeus', 'Mumbai', 'Santos'
);

CREATE TABLE messages (
  id BIGSERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX messages_group_id_id_idx ON messages (group_id, id);

ALTER TABLE group_members ADD COLUMN last_read_message_id BIGINT;
