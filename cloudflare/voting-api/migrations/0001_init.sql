CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 80),
  question TEXT NOT NULL CHECK(length(question) BETWEEN 8 AND 240),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 400),
  category TEXT NOT NULL DEFAULT 'COMMUNITY',
  mode TEXT NOT NULL CHECK(mode IN ('single','multiple')),
  max_selections INTEGER NOT NULL CHECK(max_selections >= 1 AND max_selections <= 12),
  status TEXT NOT NULL CHECK(status IN ('active','paused','closed','archived','draft')),
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  visibility TEXT NOT NULL CHECK(visibility IN ('live','after_vote','after_close')),
  total_ballots INTEGER NOT NULL DEFAULT 0 CHECK(total_ballots >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS polls_public_order ON polls(status, created_at DESC);
CREATE TABLE IF NOT EXISTS poll_options (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 90),
  color TEXT NOT NULL CHECK(length(color) = 7 AND substr(color,1,1) = '#'),
  votes INTEGER NOT NULL DEFAULT 0 CHECK(votes >= 0),
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE(poll_id, position)
);
CREATE INDEX IF NOT EXISTS poll_options_by_poll ON poll_options(poll_id, position);
CREATE TABLE IF NOT EXISTS ballots (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  voter_hash TEXT NOT NULL,
  option_ids TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(poll_id, voter_hash)
);
CREATE INDEX IF NOT EXISTS ballots_by_voter ON ballots(voter_hash, submitted_at DESC);
CREATE TABLE IF NOT EXISTS admin_sessions (
  session_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  idle_expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON admin_sessions(idle_expires_at, absolute_expires_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
  key_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);