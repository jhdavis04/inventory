import 'dotenv/config';
import { db } from '../src/prisma/db';
import { processEtsyEvents } from '../src/jobs/etsyOrders';
import { ReauthRequired } from '../src/lib/channelTokens';

async function main() {
    const businessId = Number(process.argv[2]);
    const mode = process.argv[3] ?? 'ok';
    const shopId = '99999999';
    const receiptId = '5000000001';

    // fake etsy channel
    // due to being fake, no tokens have to be processed
    let channel = await db.orm.public.SalesChannel.where({ type: 'etsy', externalShopId: shopId }).first();
    if (!channel) {
        channel = await db.orm.public.SalesChannel.create({
            businessId, type: 'etsy', displayName: 'Fake Etsy shop', externalShopId: shopId,
        });
    }

    const eventId = `etsy:test-${Date.now()}`;
    await db.orm.public.WebhookEvent.create({
        id: eventId,
        source: 'etsy',
        topic: 'order.paid',
        shopId,
        resourceUrl: `https://api.etsy.com/v3/application/shops/${shopId}/receipts/${receiptId}`,
    });

    await processEtsyEvents(async () => {
        if (mode === 'fail') throw new Error('Etsy is having a bad day');
        if (mode === 'reauth') throw new ReauthRequired('Seller must reconnect');
        return {
            receipt_id: Number(receiptId),
            is_paid: true,
            created_timestamp: Math.floor(Date.now() / 1000),
            transactions: [
            { transaction_id: 7000000001, title: 'Lavender Candle', listing_id: 111, product_id: 222,
                sku: 'LAV-001', quantity: 2, price: { amount: 2499, divisor: 100 } },
            ],
        };
    });

    console.log(await db.orm.public.WebhookEvent.where({ id: eventId }).first());
    await db.close();
}

main();