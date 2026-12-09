import { db } from '../prisma/db';
import { ReauthRequired } from '../lib/channelTokens';
import { mockEtsyShopId } from '../lib/etsyMode';
import type { EtsyReceipt } from '../lib/etsyReceipts';
import type { ReceiptFetcher } from '../jobs/etsyOrders';

export type Scenario = 'ok' | 'flaky' | 'reauth';

type Entry = { receipt: EtsyReceipt; scenario: Scenario; calls: number };

// pretend receipts, kept in memory
// if the server restarts before one is processed, the event retries and eventually fails
export const mockReceipts = new Map<string, Entry>();

export function rememberReceipt(receiptId: string, receipt: EtsyReceipt, scenario: Scenario) {
    mockReceipts.set(receiptId, { receipt, scenario, calls: 0 });
    if (mockReceipts.size > 500) mockReceipts.delete(mockReceipts.keys().next().value as string);
}

// stands in for "ask Etsy for the receipt".
export const fetchMockReceipt: ReceiptFetcher = async (channelId, _shopId, receiptId) => {
    const entry = mockReceipts.get(receiptId);
    if (!entry) throw new Error('Mock receipt not found (did the server restart?)');
    entry.calls += 1;

    if (entry.scenario === 'reauth') {
        entry.scenario = 'ok'; // reconnecting fixes it so the retry after reconnecting succeeds
        await db.orm.public.SalesChannel.where({ id: channelId }).updateAll({ needsReauth: true });
        throw new ReauthRequired('Mock: Etsy rejected the token');
    }
    if (entry.scenario === 'flaky' && entry.calls === 1) throw new Error('Mock: Etsy returned 503');

    return entry.receipt;
};

// "Connect Etsy" in mock mode: create the demo shop, or reconnect it if it needed reconnecting.
export async function ensureMockEtsyChannel(businessId: number) {
    const SalesChannel = db.orm.public.SalesChannel;
    const existing = await SalesChannel.where({ businessId, type: 'etsy' }).first();

    if (existing) {
        await SalesChannel.where({ id: existing.id }).updateAll({ needsReauth: false });
        if (existing.externalShopId) {
            // events that were waiting for the reconnect can run now.
            await db.orm.public.WebhookEvent
                .where({ source: 'etsy', shopId: existing.externalShopId, status: 'waiting_reauth' })
                .updateAll({ status: 'received' });
        }
        return existing;
    }

    return SalesChannel.create({
        businessId, type: 'etsy', displayName: 'Demo Etsy shop', externalShopId: mockEtsyShopId(businessId),
    });
}