-- Shared cache for the IELTS Prep AI server.
-- Apply: npx wrangler d1 execute ielts-prep-cache --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS answers (
  k TEXT NOT NULL,          -- sha-256 of the request (prompt + schema)
  v INTEGER NOT NULL,       -- variant number (some answers keep a few versions)
  data TEXT NOT NULL,       -- the validated JSON answer text
  created INTEGER NOT NULL,
  PRIMARY KEY (k, v)
);
CREATE TABLE IF NOT EXISTS cards (
  w TEXT PRIMARY KEY,       -- "<version>:<normalised word>"
  data TEXT NOT NULL,       -- one vocabulary card (JSON)
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS stats (
  day TEXT NOT NULL,        -- YYYY-MM-DD (UTC)
  kind TEXT NOT NULL,       -- answer_hit / answer_miss / card_hit / card_miss
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);
