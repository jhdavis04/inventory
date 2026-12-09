import { db } from '../prisma/db';
import { buildStock } from './stockMath';

// stock for every product in a business
// push the sumxs into the database queries if a business has to much history
export async function loadStock(businessId: number) {
    const [products, batches, items, adjustments] = await Promise.all([
        db.orm.public.Product.where({ businessId }).all(),
        db.orm.public.Batch.where({ businessId }).all(),
        db.orm.public.ExternalOrderItem.where({ businessId }).all(),
        db.orm.public.StockAdjustment.where({ businessId }).all(),
    ]);
    return buildStock(products, batches, items, adjustments);
}