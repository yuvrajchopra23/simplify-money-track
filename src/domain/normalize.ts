// canonical + legace Schema Nomalizer, IST month, self-transfer rules

import {parseDecimalToMinor} from './money';

export interface NormalizedTransaction {
    id: string;
    accountId: string | null;
    occurredAt: string | null; //ISO utc
    istMonth: string | null;    // yyyy-mm in asia/kolkata
    direction: 'debit' | 'credit' | null ;
    amountMinor: number | null;
    inrMinor: number | null;
    currency: string | null;
    merchant: string | null;
    category: string | null;
    status: string | null;
    isSelfTransfer: boolean;
    counterpartyAccountId: string | null;
    updatedAt: string | null;
    rawJson: string;
    deleted?: boolean;
}

const istMonthFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
});

export function toISTMonth(isoTimestamp: string): string | null{
    const date = new Date(isoTimestamp);
    if(Number.isNaN(date.getTime())) return null;
    return istMonthFormatter.format(date).slice(0, 7);
}

export function normalizeAccountId(raw: any): string | null {
    if(typeof raw?.account_id === 'string' && raw.account_id.trim()){
        return raw.account_id.trim();
    }
    if(raw?.account != null) {
        const val = String(raw.account).trim();
        return val.startsWith('acc_') ? val : `acc_${val}`;
    }
    return null;
}

export function normalizeTransaction(raw: any) : NormalizedTransaction {
    const id = String(raw.id);

    if(raw.deleted === true) {
        return {
            id,
            accountId: null,
            occurredAt: null,
            istMonth: null,
            direction: null,
            amountMinor: null,
            inrMinor: null,
            currency: null,
            merchant: null,
            category: null,
            status: null,
            isSelfTransfer: false,
            counterpartyAccountId: null,
            updatedAt: raw.updated_at ?? null,
            rawJson: JSON.stringify(raw),
            deleted: true,
        };
    }

    let occurredAt: string | null = null;
    if (typeof raw.occurred_at === 'string' && raw.occurred_at.trim()) {
        occurredAt = raw.occurred_at.trim();
    } else if (typeof raw.txn_time === 'number' && Number.isFinite(raw.txn_time)) {
        occurredAt = new Date(raw.txn_time * 1000).toISOString();
    }

    const istMonth = occurredAt ? toISTMonth(occurredAt) : null;

    //direction: 'debit'/'credit' or legacy 'DR'/'CR'
    let direction: 'debit' | 'credit' | null = null;
    const rawDir = raw.direction ?? raw.type;
    if (typeof rawDir === 'string') {
        const upper = rawDir.trim().toUpperCase();
        if(upper === 'DEBIT' || upper === 'DR') direction = 'debit';
        else if (upper === 'CREDIT' || upper === 'CR') direction = 'credit';
    }

    const currency = 
    typeof raw.currency === 'string' && raw.currency.trim()
        ? raw.currency.trim().toUpperCase()
        : raw.amount != null || raw.amount_minor != null
        ? 'INR'
        : null;

    let amountMinor: number | null = null;
    if (typeof raw.amount_minor === 'number' && Number.isFinite(raw.amount_minor)) {
        amountMinor = Math.round(raw.amount_minor);
    } else if (raw.amount != null) {
        amountMinor = parseDecimalToMinor(raw.amount);
    }

    let inrMinor: number | null = null;
    if (typeof raw.fx?.inr_minor === 'number' && Number.isFinite(raw.fx.inr_minor)) {
        inrMinor = Math.round(raw.fx.inr_minor);
    }else if (amountMinor != null && (currency === 'INR' || currency === null)) {
        inrMinor = amountMinor;
    }

    const merchant = 
        typeof raw.merchant === 'string'
        ? raw.merchant.trim()
        : typeof raw.merchant_name === 'string'
        ? raw.merchant_name.trim()
        : null;
    
    const category = 
        typeof raw.category === 'string' && raw.category.trim()
        ? raw.category.trim().toUpperCase()
        : null;
    
    const status = 
        typeof raw.status === 'string' && raw.status.trim()
        ? raw.status.trim().toUpperCase()
        : null;
    
    const counterpartyAccountId = 
        typeof raw.counterparty?.account_id === 'string'
        ? raw.counterparty.account_id
        : null;
    
    //self-transfer rule: category === 'Transfer' or counterparty.type === 'OWN_ACCOUNT'
    //Note: 'TRANSFER_OUT' (e.g. UPI/Rahul Sharma) is real peer-to-peer spend, NOT a self-transfer

    const isSelfTransfer =
        category === 'TRANSFER' || raw.counterparty?.type === 'OWN_ACCOUNT';

    return {
        id,
        accountId: normalizeAccountId(raw),
        occurredAt,
        istMonth,
        direction,
        amountMinor,
        inrMinor,
        currency,
        merchant,
        category,
        status,
        isSelfTransfer,
        counterpartyAccountId,
        updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : null,
        rawJson: JSON.stringify(raw),
    };
}

