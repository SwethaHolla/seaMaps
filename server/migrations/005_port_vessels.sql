CREATE TABLE port_vessels (
  port_id INTEGER NOT NULL REFERENCES ports (id) ON DELETE CASCADE,
  mmsi TEXT NOT NULL CHECK (mmsi ~ '^[0-9]{9}$'),
  name TEXT,
  destination TEXT,
  eta TIMESTAMPTZ,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  sog DOUBLE PRECISION,
  cog DOUBLE PRECISION,
  heading INTEGER,
  seen_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (port_id, mmsi)
);

CREATE INDEX port_vessels_mmsi_seen_idx ON port_vessels (mmsi, seen_at DESC);
