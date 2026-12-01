export const CREATE_TABLES_SQL = `
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY NOT NULL,
        bank TEXT NOT NULL,
        type TEXT NOT NULL,
        last4 TEXT NOT NULL,
        NICKNAME TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        ist_month TEXT NOT NULL,
        direction TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        inr_minor INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        merchant TEXT NOT NULL DEFAULT 'Unknown Merchant',
        category TEXT,
        status TEXT NOT NULL DEFAULT 'POSTED',
        is_self_transfer INTEGER NOT NULL DEFAULT 0,
        counterparty_account_id TEXT,
        updated_at TEXT,
        raw_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_txn_ist_month_occurred
        ON transactions (ist_month DESC, occurred_at DESC);

    CREATE INDEX IF NOT EXISTS idx_txn_merchant
        ON transactions (merchant COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS sync_state(
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT
    );
`