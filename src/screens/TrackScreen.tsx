import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import NetInfo from '@react-native-community/netinfo';
import {
  getAllAccountsMap,
  getMonthlySummaries,
  getTransactionCount,
  getTransactions,
  MonthSummary,
  TransactionRow,
  TxnFilter,
} from '../db/queries';
import { AccountRow } from '../db/database';
import { formatINRFromMinor, formatForeignFromMinor } from '../domain/money';
import { syncEngine, SyncProgress } from '../sync/syncEngine';
import { TransactionDetailModal } from './TransactionDetailModal';

type ListItem =
  | { type: 'header'; key: string; summary: MonthSummary }
  | { type: 'txn'; key: string; txn: TransactionRow };

const FILTER_OPTIONS: { id: TxnFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'received', label: 'Received' },
  { id: 'spent', label: 'Spent' },
  { id: 'self', label: 'Self' },
];

const monthTitleFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  month: 'long',
  year: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
});

function formatMonthLabel(istMonth: string): string {
  const [y, m] = istMonth.split('-').map(Number);
  if (!y || !m) return istMonth;
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return monthTitleFormatter.format(dt);
}

const MonthHeaderRow = React.memo(function MonthHeaderRow({
  summary,
}: {
  summary: MonthSummary;
}) {
  return (
    <View
      style={styles.monthHeader}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${formatMonthLabel(summary.istMonth)}, Spent ${formatINRFromMinor(
        summary.spendMinor
      )}, Earned ${formatINRFromMinor(summary.incomeMinor)}`}
    >
      <View style={styles.monthTop}>
        <Text style={styles.monthTitle}>{formatMonthLabel(summary.istMonth)}</Text>
        <Text style={styles.monthCount}>{summary.totalCount} txns</Text>
      </View>
      <View style={styles.totalsRow}>
        <View style={styles.totalPill}>
          <Text style={styles.totalLabel}>SPENT</Text>
          <Text style={styles.spendVal}>{formatINRFromMinor(summary.spendMinor)}</Text>
        </View>
        <View style={styles.totalPill}>
          <Text style={styles.totalLabel}>RECEIVED</Text>
          <Text style={styles.incomeVal}>{formatINRFromMinor(summary.incomeMinor)}</Text>
        </View>
      </View>
    </View>
  );
});

const TransactionItemRow = React.memo(function TransactionItemRow({
  txn,
  account,
  onPress,
}: {
  txn: TransactionRow;
  account?: AccountRow;
  onPress: (t: TransactionRow) => void;
}) {
  const isDebit = txn.direction === 'debit';
  const isSelf = txn.is_self_transfer === 1;
  const isPending = txn.status !== 'POSTED';
  const isForeign = txn.currency !== 'INR';

  const dateText = useMemo(() => {
    const d = new Date(txn.occurred_at);
    return Number.isNaN(d.getTime()) ? '' : shortDateFormatter.format(d);
  }, [txn.occurred_at]);

  return (
    <TouchableOpacity
      style={styles.txnRow}
      onPress={() => onPress(txn)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${txn.merchant}, ${
        isSelf ? 'Self Transfer' : isDebit ? 'Spent' : 'Received'
      } ${formatINRFromMinor(txn.inr_minor)}, ${dateText}`}
    >
      <View style={styles.txnLeft}>
        <Text style={styles.merchantText} numberOfLines={1}>
          {txn.merchant}
        </Text>
        <View style={styles.metaLine}>
          <Text style={styles.metaText}>
            {dateText} · {account ? `${account.nickname}` : txn.account_id}
          </Text>
          {isSelf && <Text style={styles.selfTag}>SELF TRANSFER</Text>}
          {isPending && <Text style={styles.pendingTag}>PENDING</Text>}
        </View>
      </View>

      <View style={styles.txnRight}>
        <Text
          style={[
            styles.amtText,
            isSelf ? styles.selfAmt : isDebit ? styles.debitAmt : styles.creditAmt,
          ]}
        >
          {isSelf ? '' : isDebit ? '-' : '+'}
          {formatINRFromMinor(txn.inr_minor)}
        </Text>
        {isForeign && (
          <Text style={styles.fxSubText}>
            {formatForeignFromMinor(txn.amount_minor, txn.currency)}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

export function TrackScreen() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<TxnFilter>('all');
  const [accounts, setAccounts] = useState<Record<string, AccountRow>>({});
  const [summaries, setSummaries] = useState<MonthSummary[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [totalStoredCount, setTotalStoredCount] = useState(0);
  const [selectedTxn, setSelectedTxn] = useState<TransactionRow | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [syncState, setSyncState] = useState<SyncProgress>({
    phase: 'idle',
    pagesSynced: 0,
    recordsProcessed: 0,
    errorMessage: null,
    lastSyncedAt: null,
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 150);
    return () => clearTimeout(timer);
  }, [search]);

  const reloadLocalData = useCallback(async (query: string, filter: TxnFilter) => {
    const [accMap, monthRows, txnRows, cnt] = await Promise.all([
      getAllAccountsMap(),
      getMonthlySummaries(query, filter),
      getTransactions(query, filter),
      getTransactionCount(),
    ]);
    setAccounts(accMap);
    setSummaries(monthRows);
    setTransactions(txnRows);
    setTotalStoredCount(cnt);
  }, []);

  useEffect(() => {
    reloadLocalData(debouncedSearch, activeFilter);
  }, [debouncedSearch, activeFilter, reloadLocalData]);

  useEffect(() => {
    const unsubSync = syncEngine.subscribe(setSyncState);
    reloadLocalData('', 'all');
    syncEngine.sync(() => reloadLocalData(debouncedSearch, activeFilter));

    const unsubNet = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false;
      setIsOffline(offline);
      if (!offline) {
        syncEngine.sync(() => reloadLocalData(debouncedSearch, activeFilter));
      }
    });

    return () => {
      unsubSync();
      unsubNet();
    };
  }, []);

  const handleRefresh = useCallback(() => {
    syncEngine.sync(() => reloadLocalData(debouncedSearch, activeFilter));
  }, [debouncedSearch, activeFilter, reloadLocalData]);

  const listItems = useMemo<ListItem[]>(() => {
    const byMonth: Record<string, TransactionRow[]> = {};
    for (const t of transactions) {
      (byMonth[t.ist_month] ||= []).push(t);
    }
    const flat: ListItem[] = [];
    for (const summary of summaries) {
      flat.push({ type: 'header', key: `hdr-${summary.istMonth}`, summary });
      const rows = byMonth[summary.istMonth] ?? [];
      for (const txn of rows) {
        flat.push({ type: 'txn', key: txn.id, txn });
      }
    }
    return flat;
  }, [summaries, transactions]);

  const isSyncing =
    syncState.phase === 'accounts' ||
    syncState.phase === 'backfill' ||
    syncState.phase === 'incremental';

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="light-content"/>

      <View style={styles.topHeader}>
        <View>
          <Text style={styles.screenTitle}>Track</Text>
          <Text style={styles.subTitle}>
            {totalStoredCount.toLocaleString('en-IN')} transactions synced ·{' '}
            {Object.keys(accounts).length} accounts
          </Text>
        </View>
        <TouchableOpacity
          onPress={handleRefresh}
          style={styles.syncChip}
          accessibilityRole="button"
          accessibilityLabel="Sync transactions now"
        >
          <Text style={styles.syncChipText}>{isSyncing ? 'Syncing...' : 'Sync'}</Text>
        </TouchableOpacity>
      </View>

      {(isOffline || syncState.errorMessage) && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineText}>
            {isOffline
              ? 'Offline mode — showing saved transactions'
              : syncState.errorMessage}
          </Text>
          <TouchableOpacity onPress={handleRefresh}>
            <Text style={styles.retryLink}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Search bar + alongside quick-filter shortcut chips */}
      <View style={styles.controlsBar}>
        <View style={styles.searchBox}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search..."
            placeholderTextColor="#64748B"
            style={styles.searchInput}
            accessibilityLabel="Search transactions by merchant or category"
          />
          {search.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearch('')}
              style={styles.clearBtn}
              accessibilityLabel="Clear search"
            >
              <Text style={styles.clearBtnText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsRow}
          style={styles.filterScroll}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() => setActiveFilter(opt.id)}
                activeOpacity={0.75}
                style={[styles.filterPill, active && styles.filterPillActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Filter by ${opt.label}`}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlashList
        data={listItems}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        renderItem={({ item }) =>
          item.type === 'header' ? (
            <MonthHeaderRow summary={item.summary} />
          ) : (
            <TransactionItemRow
              txn={item.txn}
              account={accounts[item.txn.account_id]}
              onPress={setSelectedTxn}
            />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={handleRefresh}
            tintColor="#34D399"
            colors={['#10B981']}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {isSyncing ? 'Syncing your transaction history...' : 'No transactions found'}
            </Text>
            <Text style={styles.emptySub}>
              {search || activeFilter !== 'all'
                ? 'Try clearing your search or switching the filter pill.'
                : 'Pull down to refresh once connected to the Track API.'}
            </Text>
          </View>
        }
      />

      <TransactionDetailModal
        transaction={selectedTxn}
        account={selectedTxn ? accounts[selectedTxn.account_id] : undefined}
        counterpartyAccount={
          selectedTxn?.counterparty_account_id
            ? accounts[selectedTxn.counterparty_account_id]
            : undefined
        }
        onClose={() => setSelectedTxn(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#0F0F0F',
  },
  screenTitle: { fontSize: 24, fontWeight: '800', color: '#F8FAFC', letterSpacing: -0.5 },
  subTitle: { fontSize: 12, color: '#94A3B8', marginTop: 2 },
  syncChip: {
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  syncChipText: { color: '#052E16', fontSize: 12, fontWeight: '800' },
  offlineBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#291D0A',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#78350F',
  },
  offlineText: { fontSize: 12, color: '#FCD34D', fontWeight: '600', flex: 1 },
  retryLink: { fontSize: 12, fontWeight: '800', color: '#34D399', marginLeft: 12 },

  // Search + inline shortcut pills row
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#222222',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    minWidth: 125,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#171717',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
    fontSize: 13,
    color: '#F1F5F9',
  },
  clearBtn: { paddingLeft: 6, paddingVertical: 4 },
  clearBtnText: { fontSize: 12, fontWeight: '700', color: '#94A3B8' },
  filterScroll: { flexGrow: 0, maxWidth: '58%' },
  filterChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#171717',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  filterPillActive: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
  },
  filterPillTextActive: {
    color: '#ECFDF5',
    fontWeight: '700',
  },

  monthHeader: {
    backgroundColor: '#121212',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#222222',
  },
  monthTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  monthTitle: { fontSize: 15, fontWeight: '800', color: '#F1F5F9' },
  monthCount: { fontSize: 12, color: '#94A3B8', fontWeight: '600' },
  totalsRow: { flexDirection: 'row', gap: 10 },
  totalPill: {
    flex: 1,
    backgroundColor: '#18181B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  totalLabel: { fontSize: 10, fontWeight: '700', color: '#94A3B8', letterSpacing: 0.5 },
  spendVal: { fontSize: 14, fontWeight: '800', color: '#F87171', marginTop: 2 },
  incomeVal: { fontSize: 14, fontWeight: '800', color: '#34D399', marginTop: 2 },

  txnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#090909',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#1C1C1E',
  },
  txnLeft: { flex: 1, paddingRight: 12 },
  merchantText: { fontSize: 14, fontWeight: '600', color: '#F1F5F9' },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  metaText: { fontSize: 12, color: '#94A3B8' },
  selfTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38BDF8',
    backgroundColor: '#0C2D48',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  pendingTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FBBF24',
    backgroundColor: '#291D0A',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  txnRight: { alignItems: 'flex-end' },
  amtText: { fontSize: 14, fontWeight: '700' },
  debitAmt: { color: '#F87171' },
  creditAmt: { color: '#34D399' },
  selfAmt: { color: '#94A3B8' },
  fxSubText: { fontSize: 11, color: '#94A3B8', marginTop: 2 },

  emptyBox: { padding: 40, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#E2E8F0', marginBottom: 6 },
  emptySub: { fontSize: 13, color: '#94A3B8', textAlign: 'center' },
});