-- Google Places ids are strings (e.g. "ChIJ..."), so the external id column is text.
ALTER TABLE places ALTER COLUMN osm_id TYPE TEXT USING osm_id::text;
