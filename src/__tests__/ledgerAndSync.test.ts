import { formatINRFromMinor, formatForeignFromMinor } from '../domain/money';
import { normalizeTransaction, toISTMonth } from '../domain/normalize';

describe('Indian Rupee (en-IN) Formatting & Integer Paisa Math', () => {
  test('formats standard, lakh, and crore values with Indian comma grouping', () => {
    expect(formatINRFromMinor(0)).toBe('₹0.00');
    expect(formatINRFromMinor(45000)).toBe('₹450.00');
    expect(formatINRFromMinor(23960982)).toBe('₹2,39,609.82');
    expect(formatINRFromMinor(1250000000)).toBe('₹1,25,00,000.00');
  });

  test('formats negative minor values cleanly without double minus signs', () => {
    expect(formatINRFromMinor(-15050)).toBe('-₹150.50');
  });

  test('formats original foreign currency amounts accurately', () => {
    expect(formatForeignFromMinor(2000, 'USD')).toBe('$20.00');
    expect(formatForeignFromMinor(1499, 'EUR')).toBe('€14.99');
  });
});

describe('IST (Asia/Kolkata +05:30) Calendar Month Bucketing', () => {
  test('maps late-night UTC timestamps on month end to the next IST month', () => {
    expect(toISTMonth('2026-08-31T20:00:00Z')).toBe('2026-09');
  });

  test('keeps early-day UTC timestamps in the same IST month', () => {
    expect(toISTMonth('2026-09-01T10:00:00Z')).toBe('2026-09');
  });
});

describe('Multi-Schema Transaction Normalizer', () => {
  test('normalizes standard v2 INR debit transaction', () => {
    const row = normalizeTransaction({
      id: 'txn_00001',
      account_id: 'acc_4821',
      amount_minor: 54900,
      currency: 'INR',
      direction: 'debit',
      merchant: 'Swiggy',
      category: 'FOOD_AND_DINING',
      status: 'POSTED',
      occurred_at: '2026-09-15T14:20:00Z',
    });

    expect(row.id).toBe('txn_00001');
    expect(row.inrMinor).toBe(54900);
    expect(row.currency).toBe('INR');
    expect(row.isSelfTransfer).toBe(false);
    expect(row.istMonth).toBe('2026-09');
  });

  test('normalizes legacy numeric-ID schema with string amount and timestamp alias', () => {
    const row = normalizeTransaction({
      id: 98421,
      account: 'acc_9075',
      amount: '1250.50',
      type: 'DEBIT',
      merchant_name: 'BigBasket',
      timestamp: '2026-09-04T09:00:00Z',
    });

    expect(row.id).toBe('98421');
    expect(row.accountId).toBe('acc_9075');
    expect(row.inrMinor).toBe(125050);
    expect(row.direction).toBe('debit');
    expect(row.merchant).toBe('BigBasket');
  });

  test('uses fx.inr_minor for USD card subscriptions while preserving original USD amount', () => {
    const row = normalizeTransaction({
      id: 'txn_02410',
      account_id: 'acc_3310',
      amount_minor: 2000,
      currency: 'USD',
      fx: { rate: 84.12, inr_minor: 168240 },
      direction: 'debit',
      merchant: 'Notion Labs',
      category: 'SUBSCRIPTIONS',
      status: 'POSTED',
      occurred_at: '2026-09-12T06:00:00Z',
    });

    expect(row.currency).toBe('USD');
    expect(row.amountMinor).toBe(2000);
    expect(row.inrMinor).toBe(168240);
  });

  test('marks internal OWN_ACCOUNT transfers as self-transfers while keeping TRANSFERS_OUT as spend', () => {
    const ownTransfer = normalizeTransaction({
      id: 'txn_03812',
      account_id: 'acc_4821',
      amount_minor: 3200000,
      direction: 'debit',
      category: 'TRANSFER',
      counterparty: { type: 'OWN_ACCOUNT', account_id: 'acc_3310' },
      status: 'POSTED',
      occurred_at: '2026-09-10T10:00:00Z',
    });

    const externalTransfer = normalizeTransaction({
      id: 'txn_03900',
      account_id: 'acc_4821',
      amount_minor: 500000,
      direction: 'debit',
      category: 'TRANSFERS_OUT',
      counterparty: { type: 'EXTERNAL', name: 'Landlord' },
      status: 'POSTED',
      occurred_at: '2026-09-05T10:00:00Z',
    });

    expect(ownTransfer.isSelfTransfer).toBe(true);
    expect(externalTransfer.isSelfTransfer).toBe(false);
  });

  test('handles sparse delta patches and deleted: true tombstones', () => {
    const patch = normalizeTransaction({
      id: 'txn_01050',
      category: 'GROCERIES',
      status: 'POSTED',
    });

    expect(patch.id).toBe('txn_01050');
    expect(patch.category).toBe('GROCERIES');
    expect(patch.merchant).toBeNull();
    expect(patch.inrMinor).toBeNull();
    expect(Boolean(patch.deleted)).toBe(false);

    const tombstone = normalizeTransaction({
      id: 'txn_01099',
      deleted: true,
    });

    expect(tombstone.id).toBe('txn_01099');
    expect(tombstone.deleted).toBe(true);
  });
});