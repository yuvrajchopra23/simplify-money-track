import React from 'react';
import {Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet, } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TransactionRow } from '../db/queries';
import { AccountRow } from '../db/database';
import { formatINRFromMinor, formatForeignFromMinor } from '../domain/money';

interface Props {
    transaction: TransactionRow | null;
    account?: AccountRow;
    counterpartyAccount?: AccountRow
    onClose: ()=> void;
}

const istFullFormatter = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
});

export function TransactionDetailModal({
    transaction,
    account,
    counterpartyAccount,
    onClose,
}: Props) {
    if(!transaction) return null;

    const isDebit = transaction.direction === 'debit';
    const isSelf = transaction.is_self_transfer === 1;
    const isPending = transaction.status !== 'POSTED';
    const isForeign = transaction.currency !== 'INR';

    const formattedIST = (() => {
        const d = new Date(transaction.occurred_at);
        return Number.isNaN(d.getTime()) ? transaction.occurred_at : `${istFullFormatter.format(d)} IST`;
    })();

    return (
        <Modal
            visible = {Boolean(transaction)}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={onClose}
            >
                <SafeAreaView style={styles.container}>
                    <view style={styles.topBar}>
                        <Text style={styles.topTitle}>Transaction Details</Text>
                        <TouchableOpacity
                            onPress={onClose}
                            accessibilityRole="button"
                            accessibilityLabel="Close transaction details"
                            style={styles.closeBtn}
                        >
                            <Text style={styles.closeText}>Done</Text>
                        </TouchableOpacity>
                    </view>

                    <ScrollView contentContainerStyle={styles.content}>
                        <View style={styles.heroCard}>
                            <Text style={styles.merchant}>{transaction.merchant}</Text>
                            <Text
                                style={[
                                    styles.amount,
                                    isSelf ? styles.neutralAmt : isDebit ? styles.debitAmt : styles.creditAmt,
                                    ]}
                                >
                                    {isSelf ? '' : isDebit ? '-' : '+'}
                                    {formatINRFromMinor(transaction.inr_minor)}
                            </Text>

                            {isForeign && (
                                <Text style= {styles.fxNote}>
                                    Original billed: {formatForeignFromMinor(transaction.amount_minor, transaction.currency)} {' '}
                                    ({transaction.currency})
                                </Text>
                            )}
                            <View style={styles.badgeRow}>
                                <View style={[styles.badge, isPending ? styles.warnBadge : styles.okBadge]}>
                                    <Text style={styles.badgeText}>{transaction.status}</Text>
                                </View>
                                {isSelf && (
                                    <View style={[styles.badge, styles.infoBadge]}>
                                    <Text style={styles.badgeText}>SELF TRANSFER (EXCLUDED FROM SPEND/INCOME)</Text>
                                    </View>
                                    )}
                                {transaction.category && (
                                    <View style={styles.badge}>
                                    <Text style={styles.badgeText}>{transaction.category}</Text>
                                    </View>
                                    )}
                            </View>
                        </View>

                        <View style={styles.section}>
                        <DetailRow
                            label="Account"
                            value={
                                account
                                ? `${account.nickname} (${account.bank} •••• ${account.last4})`
                                : transaction.account_id
                                }
                        />
                        {counterpartyAccount && (
              <DetailRow
                label="Counterparty Account"
                value={`${counterpartyAccount.nickname} (•••• ${counterpartyAccount.last4})`}
              />
            )}
            <DetailRow label="Date & Time (IST)" value={formattedIST} />
            <DetailRow label="UTC Timestamp" value={transaction.occurred_at} />
            <DetailRow label="IST Budget Month" value={transaction.ist_month} />
            <DetailRow label="Direction" value={transaction.direction.toUpperCase()} />
            <DetailRow label="Transaction ID" value={transaction.id} />
            {transaction.updated_at && (
              <DetailRow label="Last Updated" value={transaction.updated_at} />
            )}
          </View>

          <View style={styles.rawBox}>
            <Text style={styles.rawTitle}>Raw Payload</Text>
            <Text style={styles.rawText} selectable>
              {transaction.raw_json}
            </Text>
          </View>
        </ScrollView>
    </SafeAreaView>
</Modal>
    )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} selectable>
        {value}
      </Text>
    </View>
  );
}




const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  topTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  closeText: { fontSize: 15, fontWeight: '600', color: '#0F766E' },
  content: { padding: 16, gap: 16 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  merchant: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginBottom: 6 },
  amount: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  debitAmt: { color: '#B91C1C' },
  creditAmt: { color: '#15803D' },
  neutralAmt: { color: '#475569' },
  fxNote: { fontSize: 13, color: '#64748B', marginTop: 4 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  badge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  okBadge: { backgroundColor: '#DCFCE7' },
  warnBadge: { backgroundColor: '#FEF3C7' },
  infoBadge: { backgroundColor: '#E0F2FE' },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#1E293B' },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  detailRow: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailLabel: { fontSize: 12, color: '#64748B', marginBottom: 3 },
  detailValue: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  rawBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
  },
  rawTitle: { fontSize: 12, fontWeight: '700', color: '#94A3B8', marginBottom: 6 },
  rawText: { fontSize: 12, fontFamily: 'monospace', color: '#E2E8F0' },
});