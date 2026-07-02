CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  session_id       TEXT    PRIMARY KEY,
  creds_json       TEXT    NOT NULL DEFAULT '{}',
  keys_json        TEXT    NOT NULL DEFAULT '{}',
  connection_state TEXT    NOT NULL DEFAULT 'disconnected',
  linked_number    TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT    PRIMARY KEY,
  key_hash     TEXT    NOT NULL UNIQUE,
  label        TEXT    NOT NULL,
  ip_allowlist TEXT    NOT NULL DEFAULT '[]',
  is_active    INTEGER NOT NULL DEFAULT 1,
  last_used_at INTEGER,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_config (
  id                TEXT    PRIMARY KEY,
  session_id        TEXT    NOT NULL REFERENCES whatsapp_sessions(session_id),
  target_url        TEXT    NOT NULL,
  secret            TEXT    NOT NULL,
  subscribed_events TEXT    NOT NULL DEFAULT '[]',
  is_active         INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_outbox (
  id            TEXT    PRIMARY KEY,
  session_id    TEXT    NOT NULL,
  event_type    TEXT    NOT NULL,
  payload_json  TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'pending',
  retry_count   INTEGER NOT NULL DEFAULT 0,
  max_retries   INTEGER NOT NULL DEFAULT 5,
  next_retry_at INTEGER NOT NULL,
  locked_at     INTEGER,
  error_log     TEXT,
  created_at    INTEGER NOT NULL,
  sent_at       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_outbox_claim   ON webhook_outbox(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_outbox_created ON webhook_outbox(created_at);
