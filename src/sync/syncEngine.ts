import { Platform } from 'react-native';
import {
  getSyncState,
  persistSyncBatch,
  upsertAccounts,
  AccountRow,
} from '../db/database';
import { normalizeTransaction, NormalizedTransaction } from '../domain/normalize';

export function getApiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:4010' : 'http://localhost:4010';
}

const KEYS = {
  SYNC_TOKEN: 'sync_token',
  BACKFILL_CURSOR: 'backfill_cursor',
  BACKFILL_COMPLETE: 'backfill_complete',
  LAST_SYNCED_AT: 'last_synced_at',
};

export interface SyncProgress {
  phase: 'idle' | 'accounts' | 'backfill' | 'incremental' | 'error';
  pagesSynced: number;
  recordsProcessed: number;
  errorMessage: string | null;
  lastSyncedAt: string | null;
}

type Listener = (status: SyncProgress) => void;

class TrackSyncEngine {
  private inFlight: Promise<void> | null = null;
  private listeners = new Set<Listener>();
  private state: SyncProgress = {
    phase: 'idle',
    pagesSynced: 0,
    recordsProcessed: 0,
    errorMessage: null,
    lastSyncedAt: null,
  };

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<SyncProgress>): void {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) {
      l(this.state);
    }
  }

  async sync(onBatchApplied?: () => Promise<void> | void): Promise<void> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const promise = this.runSyncLoop(onBatchApplied).finally(() => {
      this.inFlight = null;
    });

    this.inFlight = promise;
    return promise;
  }

  private async fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async runSyncLoop(onBatchApplied?: () => Promise<void> | void): Promise<void> {
    const baseUrl = getApiBaseUrl();
    let pagesSynced = 0;
    let recordsProcessed = 0;

    try {
      this.emit({ phase: 'accounts', errorMessage: null, pagesSynced: 0, recordsProcessed: 0 });

      const accRes = await this.fetchJsonWithTimeout(`${baseUrl}/v1/accounts`);
      if (!accRes.ok) {
        throw new Error(`Accounts endpoint failed (${accRes.status})`);
      }
      const accBody = await accRes.json();
      if (Array.isArray(accBody?.items)) {
        await upsertAccounts(accBody.items as AccountRow[]);
      }

      const backfillComplete = await getSyncState(KEYS.BACKFILL_COMPLETE);
      let syncToken = await getSyncState(KEYS.SYNC_TOKEN);

      if (backfillComplete !== 'true') {
        this.emit({ phase: 'backfill' });
        let cursor = await getSyncState(KEYS.BACKFILL_CURSOR);
        let latestBackfillToken: string | null = syncToken;

        while (true) {
          const url = new URL(`${baseUrl}/v1/transactions`);
          url.searchParams.set('limit', '100');
          if (cursor) url.searchParams.set('cursor', cursor);

          const res = await this.fetchJsonWithTimeout(url.toString());
          if (!res.ok) {
            throw new Error(`Transactions backfill failed (${res.status})`);
          }
          const body = await res.json();
          const rawItems: unknown[] = Array.isArray(body?.items) ? body.items : [];
          const normalized: NormalizedTransaction[] = rawItems.map(normalizeTransaction);
          const nextCursor: string | null = body?.next_cursor ?? null;
          if (typeof body?.sync_token === 'string') {
            latestBackfillToken = body.sync_token;
          }

          pagesSynced += 1;
          recordsProcessed += normalized.length;

          if (nextCursor) {
            await persistSyncBatch(normalized, {
              [KEYS.BACKFILL_CURSOR]: nextCursor,
              ...(latestBackfillToken ? { [KEYS.SYNC_TOKEN]: latestBackfillToken } : {}),
            });
            cursor = nextCursor;
            this.emit({ pagesSynced, recordsProcessed });
            if (onBatchApplied) await onBatchApplied();
          } else {
            await persistSyncBatch(normalized, {
              [KEYS.BACKFILL_CURSOR]: null,
              [KEYS.BACKFILL_COMPLETE]: 'true',
              ...(latestBackfillToken ? { [KEYS.SYNC_TOKEN]: latestBackfillToken } : {}),
            });
            syncToken = latestBackfillToken;
            this.emit({ pagesSynced, recordsProcessed });
            if (onBatchApplied) await onBatchApplied();
            break;
          }
        }
      }

      if (syncToken) {
        this.emit({ phase: 'incremental' });
        let changeCursor: string | null = null;
        let nextSyncToken: string = syncToken;

        while (true) {
          const url = new URL(`${baseUrl}/v1/transactions/changes`);
          url.searchParams.set('since', syncToken);
          if (changeCursor) url.searchParams.set('cursor', changeCursor);

          const res = await this.fetchJsonWithTimeout(url.toString());

          if (res.status === 400 || res.status === 401 || res.status === 410) {
            await persistSyncBatch([], {
              [KEYS.BACKFILL_COMPLETE]: null,
              [KEYS.BACKFILL_CURSOR]: null,
              [KEYS.SYNC_TOKEN]: null,
            });
            await this.runSyncLoop(onBatchApplied);
            return;
          }

          if (!res.ok) {
            throw new Error(`Changes sync failed (${res.status})`);
          }

          const body = await res.json();
          const rawItems: unknown[] = Array.isArray(body?.items) ? body.items : [];
          const normalized = rawItems.map(normalizeTransaction);
          const nextCursor: string | null = body?.next_cursor ?? null;
          if (typeof body?.sync_token === 'string') {
            nextSyncToken = body.sync_token;
          }

          pagesSynced += 1;
          recordsProcessed += normalized.length;

          if (nextCursor) {
            await persistSyncBatch(normalized, {});
            changeCursor = nextCursor;
            this.emit({ pagesSynced, recordsProcessed });
          } else {
            const nowIso = new Date().toISOString();
            await persistSyncBatch(normalized, {
              [KEYS.SYNC_TOKEN]: nextSyncToken,
              [KEYS.LAST_SYNCED_AT]: nowIso,
            });
            this.emit({
              phase: 'idle',
              pagesSynced,
              recordsProcessed,
              lastSyncedAt: nowIso,
              errorMessage: null,
            });
            if (onBatchApplied) await onBatchApplied();
            break;
          }
        }
      } else {
        const nowIso = new Date().toISOString();
        await persistSyncBatch([], { [KEYS.LAST_SYNCED_AT]: nowIso });
        this.emit({ phase: 'idle', lastSyncedAt: nowIso, errorMessage: null });
      }
    } catch (err: unknown) {
      const lastSyncedAt = await getSyncState(KEYS.LAST_SYNCED_AT);
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Sync timed out — showing cached data'
          : err instanceof Error
          ? err.message
          : 'Offline — showing cached data';

      this.emit({
        phase: 'error',
        errorMessage: message,
        lastSyncedAt,
      });
    }
  }
}

export const syncEngine = new TrackSyncEngine();