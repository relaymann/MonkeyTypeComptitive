CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(255) UNIQUE,
  password_hash TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 1000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mode VARCHAR(12) NOT NULL CHECK (mode IN ('race', 'duel', 'team')),
  prompt TEXT NOT NULL,
  ranked BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(12) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  wpm INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  accuracy NUMERIC(5,2) NOT NULL DEFAULT 100,
  errors INTEGER NOT NULL DEFAULT 0,
  placement INTEGER,
  rating_before INTEGER NOT NULL DEFAULT 1000,
  rating_delta INTEGER NOT NULL DEFAULT 0,
  team_id VARCHAR(1),
  finished_at TIMESTAMPTZ,
  PRIMARY KEY (match_id, player_id)
);

CREATE INDEX IF NOT EXISTS match_players_player_id_idx ON match_players(player_id);
CREATE INDEX IF NOT EXISTS matches_created_at_idx ON matches(created_at DESC);

ALTER TABLE players ADD COLUMN IF NOT EXISTS rating INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE players ALTER COLUMN email DROP NOT NULL;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS ranked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_mode_check;
ALTER TABLE matches ADD CONSTRAINT matches_mode_check CHECK (mode IN ('race', 'duel', 'team'));
ALTER TABLE match_players ADD COLUMN IF NOT EXISTS team_id VARCHAR(1);
ALTER TABLE match_players ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE match_players ADD COLUMN IF NOT EXISTS rating_before INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE match_players ADD COLUMN IF NOT EXISTS rating_delta INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS players_rating_idx ON players(rating DESC);
