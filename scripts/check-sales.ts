import 'dotenv/config';
import { db } from '../src/prisma/db';
import { loadSales } from '../src/lib/salesData';

async function main() {
  const business = await db.orm.public.Business.where({ name: 'Wildflower Candle Co.' }).first();
  if (!business) throw new Error('demo business not found');

  const orders = await db.orm.public.ExternalOrder.where({ businessId: business.id }).include('items').all();
  console.log('orders:', orders.length);
  console.log(
    'first three:',
    orders.slice(0, 3).map((o) => ({ id: o.id, orderedAt: o.orderedAt, items: Array.isArray(o.items) ? o.items.length : o.items })),
  );

  const lines = await loadSales(business.id, 'America/Chicago');
  console.log('sale lines:', lines.length);
  await db.close();
}

main().catch((e) => {
  console.error('FAILED:', e);
  process.exit(1);
});
