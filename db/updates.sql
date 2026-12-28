-- People who ticked "Email me updates" (Cloudflare D1 database `contraclear-updates`).
-- One row per sign-up. The exact words they agreed to and when are kept, because the sender has to be able to prove consent.
CREATE TABLE IF NOT EXISTS subscribers (
  token_hash TEXT PRIMARY KEY,        -- SHA-256 of a random token only the person's browser has; it lets them leave
  email TEXT NOT NULL,
  source TEXT NOT NULL,               -- 'google' | 'passkey' | 'email'
  consent TEXT NOT NULL,              -- the wording shown next to the box
  joined_at TEXT NOT NULL             -- UTC
);
CREATE INDEX IF NOT EXISTS subscribers_email ON subscribers (email);
CREATE INDEX IF NOT EXISTS subscribers_joined ON subscribers (joined_at);
