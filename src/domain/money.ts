//exact paise math & indian en-IN formatting
const inrFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

export function formatINRFromMinor(amountMinor: number): string {
    const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
    return inrFormatter.format(safeMinor / 100);
}

export function formatForeignFromMinor(amountMinor: number, currency: string) : string {
    try{
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency.toUpperCase(),
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(Math.round(amountMinor) / 100);
    }catch{
        return `${currency} ${(Math.round(amountMinor) / 100).toFixed(2)}`;
    }
}

export function parseDecimalToMinor(amountStr: string | number): number{
    if (typeof amountStr === 'number'){
        return Math.round(amountStr *100);
    }
    const cleaned = String(amountStr). replace(/[^0-9.-]/g, '').trim();
    const parsed = Number.parseFloat(cleaned);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}