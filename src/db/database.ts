//crash safe upsert merging 
import * as SQLite from 'expo-sqlite';
import { CREATE_TABLES_SQL } from './schema';
import { NormalizedTransaction } from '../domain/normalize';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!dbInstance) {
        dbInstance = await SQLite.openDatabaseAsync('simplify_track.db');
        await dbInstance.execAsync(CREATE_TABLES_SQL);
    }
    return dbInstance;
}

export interface AccountRow {
    id: string;
    bank: string;
    type: string;
    last4: string;
    nickname: string;
}

export async function upsertAccounts(accounts: AccountRow[]): Promise<void> {
    if (accounts.length === 0) return;
    const db = await getDb();
    await db.withTransactionAsync(async() => {
        for (const acc of accounts) {
            await db.runAsync(
                `INSERT INTO accounts (id, bank, type, last4, nickname)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    bank = excluded.bank,
                    type = excluded.type,
                    last4 = excluded.last4,
                    nickname = excluded.nickname`,
                    [acc.id, acc.bank, acc.type, acc.last4, acc.nickname]
            );
        }
    });
}


export async function persistSyncBatch(
    items: NormalizedTransaction[],
    stateUpdates: Record<string, string | null>
): Promise<void> {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
        for (const item of items){
            if(item.deleted){
                await db.runAsync(`DELETE FROM transactions WHERE id = ?`, [item.id]);
                continue;
            }    

            const existing = await db.getFirstAsync<{
                account_id: string;
                occurred_at: string;
                ist_month: string;
                direction: string;
                amount_minor: number;
                inr_minor: number;
                currency: string;
                merchant: string;
                category: string| null;
                status: string;
                is_self_transfer: number;
                counterparty_account_id: string | null;
                updated_at: string | null;
                raw_json: string;
            }>(`SELECT * FROM transactions WHERE id = ? `, [item.id]);

            if(!existing) {
                if(!item.accountId || !item.occurredAt || !item.istMonth || !item.direction || item.amountMinor == null) {
                    continue; // Incomplete insert guard
                }
                await db.runAsync(
                    `INSERT INTO transactions (
                    id, account_id, occurred_at, ist_month, direction,
                    amount_minor, inr_minor, currency, merchant, category,
                    status, is_self_transfer, counterparty_account_id, updated_at, raw_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        item.id,
                        item.accountId,
                        item.occurredAt,
                        item.istMonth,
                        item.direction,
                        item.amountMinor,
                        item.inrMinor ?? item.amountMinor,
                        item.currency ?? 'INR',
                        item.merchant ?? 'Unknown Merchant',
                        item.category,
                        item.status ?? 'POSTED',
                        item.isSelfTransfer ? 1 : 0,
                        item.counterpartyAccountId,
                        item.updatedAt,
                        item.rawJson,
                    ]
                );
            }else{
                //merge partial patch onto existing row cleanly
                let mergedRaw = item.rawJson;
                try{
                    mergedRaw = JSON.stringify({
                        ...JSON.parse(existing.raw_json),
                        ...JSON.parse(item.rawJson),
                    });
                }catch{
                    mergedRaw = item.rawJson;
                }

                const nextCurrency = item.currency ?? existing.currency;
                const nextAmountMinor = item.amountMinor ?? existing.amount_minor;
                const nextInrMinor = 
                    item.inrMinor ?? 
                    (item.amountMinor != null && nextCurrency === 'INR'
                        ? item.amountMinor
                        : existing.inr_minor);

                await db.runAsync(
                    `UPDATE transactions SET
                    account_id = ?,
                    occurred_at = ?,
                    ist_month = ?,
                    direction = ?,
                    amount_minor = ?,
                    inr_minor = ?,
                    currency = ?,
                    merchant = ?,
                    category = ?,
                    status = ?,
                    is_self_transfer = ?,
                    counterparty_account_id = ?,
                    updated_at = ?,
                    raw_json = ?
                WHERE id = ?
                    `,
                    [
                    item.accountId ?? existing.account_id,
                    item.occurredAt ?? existing.occurred_at,
                    item.istMonth ?? existing.ist_month,
                    item.direction ?? existing.direction,
                    nextAmountMinor,
                    nextInrMinor,
                    nextCurrency,
                    item.merchant ?? existing.merchant,
                    item.category !== undefined ? item.category : existing.category,    
                    item.status ?? existing.status,
                    item.category !== null || item.counterpartyAccountId !== null
                    ? item.isSelfTransfer
                    ? 1
                    : 0
                    : existing.is_self_transfer,
                    item.counterpartyAccountId ?? existing.counterparty_account_id,
                    item.updatedAt ?? existing.updated_at,
                    mergedRaw,
                    item.id,  
                    ]
                );
            }
        }

        for (const [key, value] of Object.entries(stateUpdates)) {
            if(value === null) {
                await db.runAsync(`DELETE FROM sync_state WHERE key = ? `, [key]);
            }else {
                await db.runAsync(
                    `INSERT INTO sync_state (key, value) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
                    [key, value]
                );
            }
        }
    });
}

export async function getSyncState(key: string) : Promise<string | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<{value: string}>(
        `SELECT value FROM sync_state WHERE key = ?`,
        [key]
    );

    return row?.value ?? null;
} 