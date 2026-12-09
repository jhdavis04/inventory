export type StockStatus = 'ok' | 'low' | 'out' | 'oversold';

export type StockRow = {
	productId: number;
	name: string;
	sku: string | null;
	made: number;      // units recorded in batches
	sold: number;      // units sold on any channel
	adjusted: number;  // net of manual adjustments (restocks, damage, recounts)
	onHand: number;
	lowStockAt: number;
	status: StockStatus;
};

// Adds up [productId, amount] pairs per product.
export function tally(pairs: readonly (readonly [number, number])[]): Map<number, number> {
	const totals = new Map<number, number>();
	for (const [id, amount] of pairs) totals.set(id, (totals.get(id) ?? 0) + amount);
	return totals;
}

export function stockStatus(onHand: number, lowStockAt: number): StockStatus {
	if (onHand < 0) return 'oversold'; // sold more than was recorded as made
	if (onHand === 0) return 'out';
	if (lowStockAt > 0 && onHand <= lowStockAt) return 'low';
	return 'ok';
}

export function buildStock(
	products: { id: number; name: string; sku: string | null; lowStockAt: number }[],
	batches: { productId: number; qtyMade: number }[],
	items: { productId: number | null; quantity: number }[],
	adjustments: { productId: number; quantityChange: number }[],
): StockRow[] {
	const made = tally(batches.map((b) => [b.productId, b.qtyMade] as const));
	const sold = tally(items.flatMap((i) => (i.productId === null ? [] : [[i.productId, i.quantity] as const])));
	const adjusted = tally(adjustments.map((a) => [a.productId, a.quantityChange] as const));

	return products
		.map((p) => {
			const m = made.get(p.id) ?? 0;
			const s = sold.get(p.id) ?? 0;
			const a = adjusted.get(p.id) ?? 0;
			const onHand = m - s + a;
			return {
				productId: p.id, name: p.name, sku: p.sku,
				made: m, sold: s, adjusted: a, onHand,
				lowStockAt: p.lowStockAt, status: stockStatus(onHand, p.lowStockAt),
			};
		})
		.sort((x, y) => x.name.localeCompare(y.name));
}