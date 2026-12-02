import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, RefreshControl, StyleSheet, StatusBar, } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import NetInfo from '@react-native-community/netinfo';
import { getAllAccountsMap, getMonthlySummaries, getTransactionCount, getTransactions, MonthSummary, TransactionRow } from '../db/queries';
import {AccountRow} from '../db/database';
import { formatINRFromMinor, formatForeignFromMinor} from '../domain/money';
import { syncEngine, SyncProgress } from '../sync/syncEngine';
import { TransactionDetailModal } from './TransactionDetailModal';

type ListItem =
    |{type: 'header'; key: string; summary: MonthSummary}
    |{type: 'txn'; key: string; txn: TransactionRow};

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

function formatMonthLabel(istMonth: string): string{
    const [y, m] = istMonth.split('-').map(Number);
    if(!y || !m) return istMonth;
    const dt = new Date(Date.UTC(y, m-1, 15,12,0,0));
    return monthTitleFormatter.format(dt);
}

const MonthHeaderRow = React.memo(function MonthHeaderRow({
    summary,
}:{
    summary: MonthSummary;
}){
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
            <Text style={styles.totalLabel}>EARNED</Text>
            <Text style={styles.incomeVal}>{formatINRFromMinor(summary.incomeMinor)}</Text>
            </View>
            </View>  
        </View>
    );
});

const TransactionItemRow = React.memo(function transactionItemRow({
    txn,
    account,
    onPress,
}:{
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
            onPress= {() => onPress(txn)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${txn.merchant}, ${
                isSelf ? 'Self Transfer' : isDebit ? 'Spent' : 'Earned'} 
                ${formatINRFromMinor(txn.inr_minor)}, ${dateText}
            }`}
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

export function TrackScreen(){
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [accounts, setAccounts] = useState<Record<string, AccountRow>>({});
    const [summaries, setSummaries] = useState<MonthSummary[]>([]);
    const [transactions, setTransactions] = useState<TransactionRow[]>([]);
    const [totalStoredCount, setTotalStoredCount] = useState(0);
    const [selectedTxn, setSelectedTxn] = useState<TransactionRow | null>(null);
    const [isOffline, setIsOffline] = useState(false);
    const [syncState, setSyncState] = useState<SyncProgress>({
        phase:'idle',
        pagesSynced: 0,
        recordsProcessed: 0,
        errorMessage: null,
        lastSyncedAt: null,
    });

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 150);
        return () => clearTimeout(timer);
    }, [search]);

    const reloadLocalData = useCallback(async (query: string) => {
        const [accMap, monthRows, txnRows, cnt] = await Promise.all([
            getAllAccountsMap(),
            getMonthlySummaries(query),
            getTransactions(query),
            getTransactionCount(),
        ]);
        setAccounts(accMap);
        setSummaries(monthRows);
        setTransactions(txnRows);
        setTotalStoredCount(cnt);
    }, []);

    useEffect(() => {
        reloadLocalData(debouncedSearch);
    }, [debouncedSearch, reloadLocalData]);

    useEffect(() => {
        const unsubSync = syncEngine.subscribe(setSyncState);
        //load cached SQLite immediately on launch, then sync in background
        reloadLocalData('');
        syncEngine.sync(() => reloadLocalData(debouncedSearch));

        const unsubNet = NetInfo.addEventListener((state) => {
            const offline = state.isConnected === false;
            setIsOffline(offline);
            if(!offline){
                syncEngine.sync(() => reloadLocalData(debouncedSearch));
            }
        });

        return () => {
            unsubSync();
            unsubNet();
        };
    }, []);

    const handleRefresh = useCallback(() => {
        syncEngine.sync(() => reloadLocalData(debouncedSearch));
    }, [debouncedSearch, reloadLocalData]);

    const listItems = useMemo<ListItem[]>(() => {
        const byMonth: Record<string, TransactionRow[]> = {};
        for(const t of transactions){
            (byMonth[t.ist_month] ||= []).push(t);
        }
        const flat: ListItem[] = [];
        for(const summary of summaries) {
            flat.push({type: 'header', key: `hdr-${summary.istMonth}`, summary});
            const rows = byMonth[summary.istMonth] ?? [];
            for (const txn of rows) {
                flat.push({type: 'txn', key: txn.id, txn});
            }
        }
        return flat;
    }, [summaries, transactions]);

    const isSyncing = syncState.phase === 'accounts' ||
                      syncState.phase === 'backfill' ||
                      syncState.phase === 'incremental';

    return (
        <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content"/>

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

      <View style={styles.searchWrap}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search merchant or category (e.g. Swiggy, Rent)..."
          placeholderTextColor="#94A3B8"
          style={styles.searchInput}
          clearButtonMode="while-editing"
          accessibilityLabel="Search transactions by merchant or category"
        />
        {search.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearch('')}
            style={styles.clearBtn}
            accessibilityLabel="Clear search"
          >
            <Text style={styles.clearBtnText}>Clear</Text>
          </TouchableOpacity>
        )}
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
        refreshControl={<RefreshControl refreshing={isSyncing} onRefresh={handleRefresh} />}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {isSyncing ? 'Syncing your transaction history...' : 'No transactions found'}
            </Text>
            <Text style={styles.emptySub}>
              {search
                ? 'Try a different merchant or category keyword.'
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
    screen: { flex: 1, backgroundColor: '#F8FAFC' },
    topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  screenTitle: { fontSize: 24, fontWeight: '800', color: '#0F172A', letterSpacing: -0.5 },
  subTitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  syncChip: {
    backgroundColor: '#0F766E',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  syncChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  offlineBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  offlineText: { fontSize: 12, color: '#92400E', fontWeight: '600', flex: 1 },
  retryLink: { fontSize: 12, fontWeight: '800', color: '#0F766E', marginLeft: 12 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  clearBtn: { marginLeft: 10, paddingVertical: 6, paddingHorizontal: 8 },
  clearBtnText: { fontSize: 13, fontWeight: '600', color: '#0F766E' },
  monthHeader: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  monthTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  monthTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  monthCount: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  totalsRow: { flexDirection: 'row', gap: 10 },
  totalPill: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  totalLabel: { fontSize: 10, fontWeight: '700', color: '#64748B', letterSpacing: 0.5 },
  spendVal: { fontSize: 14, fontWeight: '800', color: '#B91C1C', marginTop: 2 },
  incomeVal: { fontSize: 14, fontWeight: '800', color: '#15803D', marginTop: 2 },
  txnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  txnLeft: { flex: 1, paddingRight: 12 },
  merchantText: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  metaText: { fontSize: 12, color: '#64748B' },
  selfTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0369A1',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  pendingTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  txnRight: { alignItems: 'flex-end' },
  amtText: { fontSize: 14, fontWeight: '700' },
  debitAmt: { color: '#B91C1C' },
  creditAmt: { color: '#15803D' },
  selfAmt: { color: '#64748B' },
  fxSubText: { fontSize: 11, color: '#64748B', marginTop: 2 },
  emptyBox: { padding: 40, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#334155', marginBottom: 6 },
  emptySub: { fontSize: 13, color: '#64748B', textAlign: 'center' },
});