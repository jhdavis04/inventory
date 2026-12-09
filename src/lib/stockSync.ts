import { db } from '../prisma/db';
import { enabledChannelTypes } from './features';
import { loadStock } from './stock';

const orm = db.orm.public;

type Channel = { id: number; type: string; displayName: string };
export type StockClient = (channel: Channel, sku: string, quantity: number) => Promise<{ ok: boolean; detail: string }>;

export const mockStockClient: StockClient = async (channel, sku, quantity) => ({
	ok: true,
	detail: `Set stock for ${sku} to ${quantity} on ${channel.displayName}`,
});

// One client per channel type. All of them are mocks. A live Etsy client would call Etsy's
// inventory API with the seller's token, and a live Shopify one would use Shopify's inventory API.
const clients: Record<string, StockClient> = { etsy: mockStockClient, custom: mockStockClient, shopify: mockStockClient };

// After stock changes, tell every OTHER channel that lists the product the new number.
// Pass 0 for exceptChannelId to tell every channel.
export async function pushStockUpdates(businessId: number, exceptChannelId: number, productIds: number[]): Promise<void> {
	if (productIds.length === 0) return;

	const [stock, channels, mappings] = await Promise.all([
		loadStock(businessId),
		orm.SalesChannel.where({ businessId }).all(),
		orm.ProductMapping.where({ businessId }).all(),
	]);
	const targets = channels.filter((c) => c.id !== exceptChannelId && enabledChannelTypes().includes(c.type));
	const listed = new Set(mappings.map((m) => `${m.salesChannelId}:${m.productId}`));

	for (const productId of new Set(productIds)) {
		const row = stock.find((r) => r.productId === productId);
		if (!row?.sku) continue; // no SKU means nothing to tell the other channel
		const quantity = Math.max(0, row.onHand); // never publish a negative number

		for (const channel of targets) {
			if (!listed.has(`${channel.id}:${productId}`)) continue; // the product isn't listed on that channel

			const client = clients[channel.type] ?? mockStockClient;
			let result: { ok: boolean; detail: string };
			try {
				result = await client(channel, row.sku, quantity);
			} catch (e) {
				result = { ok: false, detail: e instanceof Error ? e.message : String(e) };
			}

			await orm.SyncLog.create({
				businessId, salesChannelId: channel.id, productId, sku: row.sku, quantity,
				mode: 'mock', status: result.ok ? 'sent' : 'failed', detail: result.detail.slice(0, 300),
			});
		}
	}
}