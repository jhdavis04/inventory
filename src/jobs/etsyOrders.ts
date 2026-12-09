import { db } from '../prisma/db';
import { ReauthRequired, getAccessToken } from '../lib/channelTokens';
import { etsyFetch, refreshEtsyToken } from '../lib/etsyHelpers';
import { costSnapshot, resolveProductId, saveExternalOrder } from '../lib/orders';
import type { IncomingLine } from '../lib/orders';
import { PermanentError, moneyToNumber, receiptIdFrom } from '../lib/etsyReceipts';
import type { EtsyReceipt } from '../lib/etsyReceipts';
import { toDbTime, toMillis } from '../lib/time';

//-- 
import { etsyMock } from '../lib/etsyMode';
import { fetchMockReceipt } from '../mock/etsyMock';
import { pushStockUpdates } from '../lib/stockSync';

const WebhookEvent = db.orm.public.WebhookEvent;
const SalesChannel = db.orm.public.SalesChannel;

const MAX_ATTEMPTS = 8;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type EventToProcess = {
	id: string;
	topic: string;
	shopId: string;
	resourceUrl: string | null;
	attempts: number;
};

// fetches full receipt
// uses a fake in tests so etsy isnt actually needed
export type ReceiptFetcher = (channelId: number, shopId: string, receiptId: string) => Promise<EtsyReceipt>;

//--
const defaultFetcher = (): ReceiptFetcher => (etsyMock() ? fetchMockReceipt : fetchReceiptFromEtsy);
//--

const fetchReceiptFromEtsy: ReceiptFetcher = async (channelId, shopId, receiptId) => {
	// throws ReauthRequired if the seller has to reconnect.
	const token = await getAccessToken(channelId, refreshEtsyToken);
	const res = await etsyFetch(`/shops/${shopId}/receipts/${receiptId}`, token);

	if (res.status === 401) {
		await SalesChannel.where({ id: channelId }).updateAll({ needsReauth: true });
		throw new ReauthRequired('Etsy rejected the token');
	}
	if (!res.ok) throw new Error(`Etsy returned ${res.status} for receipt ${receiptId}`); // 429 and 5xx retry later

	return (await res.json()) as EtsyReceipt;
};

const setStatus = (id: string, status: string, lastError?: string) =>
	WebhookEvent.where({ id }).updateAll({ status, ...(lastError ? { lastError: lastError.slice(0, 500) } : {}) });

async function handle(event: EventToProcess, fetchReceipt: ReceiptFetcher): Promise<void> {
	if (event.topic !== 'order.paid') {
		await setStatus(event.id, 'ignored');
		return;
	}

	const channel = await SalesChannel.where({ type: 'etsy', externalShopId: event.shopId }).first();
	if (!channel) {
		await setStatus(event.id, 'ignored', 'No connected Etsy channel for this shop');
		return;
	}

	const receiptId = receiptIdFrom(event.resourceUrl, event.shopId);
	const receipt = await fetchReceipt(channel.id, event.shopId, receiptId);

	if (String(receipt.receipt_id) !== receiptId || !Array.isArray(receipt.transactions)) {
		throw new PermanentError('Unexpected receipt');
	}
	if (receipt.is_paid === false) throw new Error('Receipt is not marked paid yet'); // retry shortly

	const seconds = receipt.created_timestamp ?? receipt.create_timestamp;
	if (!seconds) throw new PermanentError('Receipt has no created timestamp');

	// reads first outside the transaction.
	const lines: IncomingLine[] = await Promise.all(
		receipt.transactions.map(async (t) => {
			const productId = await resolveProductId(channel.id, channel.businessId, [t.sku, t.product_id, t.listing_id]);
			return {
				externalLineItemId: String(t.transaction_id),
				title: t.title ?? 'Etsy item',
				sku: t.sku || null,
				quantity: t.quantity,
				unitPrice: moneyToNumber(t.price),
				productId,
				unitCost: productId ? await costSnapshot(channel.businessId, productId) : null,
			};
		}),
	);

	await db.transaction(async (tx) => {
		// the order and the processed tag are saved together so a crash wont have only one
		await saveExternalOrder(
			tx,
			channel,
			{ externalOrderId: receiptId, orderedAt: toDbTime(seconds * 1000) },
			lines,
		);
		await tx.orm.public.WebhookEvent.where({ id: event.id }).updateAll({ status: 'processed' });
	});
}

async function processOne(event: EventToProcess, fetchReceipt: ReceiptFetcher): Promise<void> {
	// --
	const delayMs = etsyMock() ? Math.min(2 ** (event.attempts + 1) * 5_000, 60_000) : Math.min(2 ** (event.attempts + 1), 60) * 60_000;
	// --
	try {
		await handle(event, fetchReceipt);
	} catch (e) {
		const message = e instanceof Error ? e.message : String(e);

		if (e instanceof ReauthRequired) {
			// not the job's fault the seller must reconnect causes requeue
			await setStatus(event.id, 'waiting_reauth', message);
		} else if (e instanceof PermanentError || event.attempts + 1 >= MAX_ATTEMPTS) {
			console.error('Etsy event failed for good:', event.id, message);
			await WebhookEvent.where({ id: event.id }).updateAll({
				status: 'failed',
				attempts: event.attempts + 1,
				lastError: message.slice(0, 500),
			});
		} else {
			const minutes = Math.min(2 ** (event.attempts + 1), 60);
			await WebhookEvent.where({ id: event.id }).updateAll({
				status: 'received',
				attempts: event.attempts + 1,
				lastError: message.slice(0, 500),
				nextAttemptAt: toDbTime(Date.now() + delayMs)
			});
		}
	}
}

let running = false;

// one pass over everything thats due
export async function processEtsyEvents(fetchReceipt: ReceiptFetcher = fetchReceiptFromEtsy): Promise<void> {
	if (running) return; // one pass at a time in this process
	running = true;

	try {
		const waiting = await WebhookEvent.where({ source: 'etsy', status: 'received' }).all();
		const due = waiting
			.filter((e) => toMillis(e.nextAttemptAt) <= Date.now())
			.sort((a, b) => toMillis(a.nextAttemptAt) - toMillis(b.nextAttemptAt));

		for (const event of due) {
			// Claim it. If another process got there first, this matches nothing and we skip it.
			const claimed = await WebhookEvent.where({ id: event.id, status: 'received' }).updateAll({ status: 'processing' });
			if (claimed.length === 0) continue;

			await processOne(event, fetchReceipt);
			await sleep(150); // keeps about 6 requests a second per Etsy's per-second limit
		}
	} finally {
		running = false;
	}
}

export async function startEtsyOrderProcessor(): Promise<void> {
	// a crash mid-job leaves events stuck as 'processing'. With one server process, put them back.
	await WebhookEvent.where({ source: 'etsy', status: 'processing' }).updateAll({ status: 'received' });

	const run = () => processEtsyEvents().catch((e) => console.error('Etsy processor pass failed:', e));
	run();
	setInterval(run, 30_000).unref();
	//--
	setInterval(run, etsyMock() ? 5_000 : 30_000).unref();
	//--
}