import { Client, type QueryResult, type QueryResultRow } from 'pg';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL,
  source_name TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  pass_count INTEGER NOT NULL,
  fail_count INTEGER NOT NULL,
  pass_rate NUMERIC(5,1) NOT NULL,
  summary JSONB NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS batch_rows (
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  score INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  findings JSONB NOT NULL,
  metrics JSONB NOT NULL,
  PRIMARY KEY (batch_id, idx)
);
CREATE INDEX IF NOT EXISTS batch_rows_batch_idx ON batch_rows(batch_id);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS api_keys_user_idx ON api_keys(user_id);
CREATE TABLE IF NOT EXISTS api_usage (
  key_id TEXT NOT NULL,
  minute TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key_id, minute)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS edit_token_hash TEXT;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS total_rows INTEGER;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS processed_rows INTEGER NOT NULL DEFAULT 0;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS api_key_id TEXT;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS error TEXT;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS last_progress_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- Rows that never reached the checks (blank lines at the end of a file, malformed JSONL lines).
ALTER TABLE batches ADD COLUMN IF NOT EXISTS skipped_rows INTEGER NOT NULL DEFAULT 0;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS skipped_note TEXT;
-- Sentence mode vs word-list mode, and the count of rows that are neither pass nor fail.
ALTER TABLE batches ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'sentences';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS review_count INTEGER NOT NULL DEFAULT 0;
-- The verification stage the user watches: rows checked a second time before they are shown.
ALTER TABLE batches ADD COLUMN IF NOT EXISTS verify_started_at TIMESTAMPTZ;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS verified_rows INTEGER NOT NULL DEFAULT 0;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS verify_drift INTEGER NOT NULL DEFAULT 0;
-- Data Explorer fixes: the original row is never overwritten, a corrected copy is stored beside it.
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS corrected_text TEXT;
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS corrected_at TIMESTAMPTZ;
-- A fix is re-checked: the new result is stored beside the original, never over it.
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS rescore_score INTEGER;
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS rescore_verdict TEXT;
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS rescore_findings JSONB;
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS rescored_at TIMESTAMPTZ;
-- Junk rows can be excluded from the dataset instead of corrected.
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS excluded BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE batch_rows ADD COLUMN IF NOT EXISTS excluded_at TIMESTAMPTZ;
-- Batch statistics are recomputed after a review edit, never accumulated in place.
ALTER TABLE batches ADD COLUMN IF NOT EXISTS stats_state TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS stats_updated_at TIMESTAMPTZ;
ALTER TABLE batches ADD COLUMN IF NOT EXISTS stats_version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS batches_owner_idx ON batches(owner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS email_tokens_user_idx ON email_tokens(user_id, purpose);
CREATE INDEX IF NOT EXISTS email_tokens_expiry_idx ON email_tokens(expires_at);
CREATE TABLE IF NOT EXISTS login_failures (
  key TEXT NOT NULL,
  bucket TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, bucket)
);
`;

let schemaReady: Promise<void> | null = null;

/**
 * One connection per operation, never a shared pool.
 *
 * Cloudflare Workers binds a TCP socket to the request that opened it. A `pg` pool kept in module
 * scope outlives that request, so the next request that picks up an idle client awaits a socket it
 * may no longer use: the query never settles, and the runtime cancels the request ("your Worker's
 * code had hung and would never generate a response"). The browser then receives Cloudflare's HTML
 * error page where it expected JSON. Opening the connection inside the request that needs it keeps
 * every socket on the request that owns it.
 */
function connectionOptions() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  return {
    connectionString,
    connectionTimeoutMillis: 10_000,
    ssl: connectionString.includes('sslmode=disable') ? undefined : { rejectUnauthorized: false }
  };
}

/** A pooled client's shape, so callers that begin a transaction keep working unchanged. */
export interface DbClient {
  query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
  release(): void;
}

export interface Db {
  query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
  connect(): Promise<DbClient>;
}

const db: Db = {
  async query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]) {
    const client = new Client(connectionOptions());
    await client.connect();
    try {
      return await client.query<R>(text, values as never[]);
    } finally {
      await client.end().catch(() => {});
    }
  },
  async connect() {
    const client = new Client(connectionOptions());
    await client.connect();
    let closed = false;
    return {
      query: <R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]) =>
        client.query<R>(text, values as never[]),
      release: () => {
        if (closed) return;
        closed = true;
        // A client that already errored has nothing left to close; the request is ending either way.
        void client.end().catch(() => {});
      }
    };
  }
};

/** Kept under its old name so every call site stays as it was; it no longer hands out a pool. */
export function getPool(): Db {
  return db;
}

export async function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const client = await getPool().connect();
      try {
        await client.query(SCHEMA_SQL);
      } finally {
        client.release();
      }
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}
