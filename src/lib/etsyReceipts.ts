export class PermanentError extends Error {}

export type Money = { amount: number | string; divisor: number };

export type EtsyTransaction = {
    transaction_id: number;
    title?: string | null
    listing_id?: number | null;
    product_id?: number | null;
    sku?: string | null;
    quantity: number;
    price: Money;
};

export type EtsyReceipt = {
    receipt_id: number;
    is_paid?: boolean;
    created_timestamp?: number;
    create_timestamp?: number;
    transactions?: EtsyTransaction[];
};

// etsy sends money using whole minor units with a divisor
// if it is not whole number, it is refused rather than guess
export function moneyToNumber(m: Money): number {
	const raw = m.amount;
	const isWholeAmount =
		(typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0) ||
		(typeof raw === 'string' && /^\d{1,15}$/.test(raw));

	if (!isWholeAmount || !Number.isFinite(m.divisor) || !(m.divisor > 0)) {
		throw new PermanentError('Unexpected price format');
	}
	return Number(raw) / m.divisor;
}

// prevent URL fetching, only takes out receipt id and check shop matching
export function receiptIdFrom(resourceUrl: string | null, shopId: string): string {
	const match = /^https:\/\/(?:api|openapi)\.etsy\.com\/v3\/application\/shops\/(\d+)\/receipts\/(\d+)\/?$/.exec(resourceUrl ?? '',);
	if (!match || match[1] !== shopId) throw new PermanentError('Unexpected resource_url');
	return match[2];
}
