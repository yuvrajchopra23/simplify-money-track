import { getDb, AccountRow } from './database';

export type TxnFilter = 'all' | 'received' | 'spent' | 'self';

export interface TransactionRow {
  id: string;
  account_id: string;
  occurred_at: string;
  ist_month: string;
  direction: 'debit' | 'credit';
  amount_minor: number;
  inr_minor: number;
  currency: string;
  merchant: string;
  category: string | null;
  status: string;
  is_self_transfer: number;
  counterparty_account_id: string | null;
  updated_at: string | null;
  raw_json: string;
}

export interface MonthSummary {
  istMonth: string;
  spendMinor: number;
  incomeMinor: number;
  settledCount: number;
  totalCount: number;
}

export async function getAllAccountsMap(): Promise<Record<string, AccountRow>> {
  const db = await getDb();
  const rows = await db.getAllAsync<AccountRow>(`SELECT * FROM accounts`);
  const map: Record<string, AccountRow> = {};
  for (const r of rows) {
    map[r.id] = r;
  }
  return map;
}

function buildFilterClause(
  searchQuery: string,
  filter: TxnFilter
): { whereSql: string; params: (string | number)[] } {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  const trimmed = searchQuery.trim();
  if (trimmed.length > 0) {
    const pattern = `%${trimmed}%`;
    conditions.push(`(merchant LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE)`);
    params.push(pattern, pattern);
  }

  if (filter === 'received') {
    conditions.push(`(is_self_transfer = 0 AND direction = 'credit')`);
  } else if (filter === 'spent') {
    conditions.push(`(is_self_transfer = 0 AND direction = 'debit')`);
  } else if (filter === 'self') {
    conditions.push(`(is_self_transfer = 1)`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereSql, params };
}

export async function getMonthlySummaries(
  searchQuery = '',
  filter: TxnFilter = 'all'
): Promise<MonthSummary[]> {
  const db = await getDb();
  const { whereSql, params } = buildFilterClause(searchQuery, filter);

  const rows = await db.getAllAsync<{
    ist_month: string;
    spend_minor: number | null;
    income_minor: number | null;
    settled_count: number;
    total_count: number;
  }>(
    `SELECT
        ist_month,
        SUM(CASE WHEN status = 'POSTED' AND is_self_transfer = 0 AND direction = 'debit' THEN inr_minor ELSE 0 END) AS spend_minor,
        SUM(CASE WHEN status = 'POSTED' AND is_self_transfer = 0 AND direction = 'credit' THEN inr_minor ELSE 0 END) AS income_minor,
        SUM(CASE WHEN status = 'POSTED' THEN 1 ELSE 0 END) AS settled_count,
        COUNT(*) AS total_count
      FROM transactions
      ${whereSql}
      GROUP BY ist_month
      ORDER BY ist_month DESC`,
    params
  );

  return rows.map((r) => ({
    istMonth: r.ist_month,
    spendMinor: r.spend_minor ?? 0,
    incomeMinor: r.income_minor ?? 0,
    settledCount: r.settled_count ?? 0,
    totalCount: r.total_count ?? 0,
  }));
}

export async function getTransactions(
  searchQuery = '',
  filter: TxnFilter = 'all'
): Promise<TransactionRow[]> {
  const db = await getDb();
  const { whereSql, params } = buildFilterClause(searchQuery, filter);

  return db.getAllAsync<TransactionRow>(
    `SELECT * FROM transactions
     ${whereSql}
     ORDER BY occurred_at DESC, id DESC`,
    params
  );
}

export async function getTransactionCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM transactions`);
  return row?.cnt ?? 0;
}