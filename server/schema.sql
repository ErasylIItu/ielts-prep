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
-- Personal access codes: the owner creates them, each one works for one account only.
CREATE TABLE IF NOT EXISTS codes (
  code TEXT PRIMARY KEY,    -- e.g. K7QM2XPA (shown as K7QM-2XPA)
  created INTEGER NOT NULL,
  note TEXT,                -- the owner's note ("Aru, group 2")
  daily_limit INTEGER NOT NULL DEFAULT 0, -- AI requests per day, 0 = no limit
  days INTEGER NOT NULL DEFAULT 0,        -- valid this many days after activation, 0 = forever
  user_id TEXT,             -- Supabase user id of the account that activated it
  email TEXT,               -- that account's email (shown to the owner only)
  redeemed INTEGER,
  expires INTEGER,
  disabled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS codes_user ON codes(user_id);
CREATE TABLE IF NOT EXISTS usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,        -- YYYY-MM-DD (Kazakhstan time)
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
