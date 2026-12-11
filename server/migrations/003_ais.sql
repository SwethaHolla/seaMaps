CREATE TABLE vessels (
  mmsi TEXT PRIMARY KEY CHECK (mmsi ~ '^[0-9]{9}$'),
  name TEXT,
  ais_destination_raw TEXT,
  ais_eta TIMESTAMPTZ,
  matched_port_id INTEGER REFERENCES ports (id) ON DELETE SET NULL,
  ais_updated_at TIMESTAMPTZ
);

CREATE TABLE port_aliases (
  port_id INTEGER NOT NULL REFERENCES ports (id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  PRIMARY KEY (port_id, alias),
  UNIQUE (alias)
);

ALTER TABLE users ADD COLUMN vessel_mmsi TEXT REFERENCES vessels (mmsi) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN override_destination_raw TEXT;
