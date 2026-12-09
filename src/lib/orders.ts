import { db } from '../prisma/db';
import { calculateProductCost } from '../lib/cost';
import { toDecimal } from '../lib/helperFunctions';

// the cost to make one unit right now and saved to sell so changes don't affect old orders
// null when unsure
export async function costSnapshot(businessId: number, productId: number): Promise<number | null> {
    const result = await calculateProductCost(businessId, productId);
    return result?.cost ?? null;
}

// match a platforms identifiers to one products
export async function resolveProductId(salesChannelId: number, businessId: number, keys: unknown[]): Promise<number | null> {
    for (const key of keys.filter((k) => k !== null && k !== undefined && k !== '').map(String)) {
        const mapping = await db.orm.public.ProductMapping.where({ salesChannelId, businessId, externalSkuOrProductId: key }).first();
        if (mapping) return mapping.productId;
    }
    return null;
}

export type IncomingLine = {
    externalLineItemId: string;
    title: string;
    sku: string | null;
    quantity: number;
    unitPrice: number;
    productId: number | null;
    unitCost: number | null;
};

type Tx = Pick<typeof db, 'orm'>;

export async function saveExternalOrder(tx: Tx, channel: { id: number; businessId: number }, order: { externalOrderId: string; orderedAt: Date }, lines: IncomingLine[]): Promise<boolean> {
    const existing = await tx.orm.public.ExternalOrder.where({ salesChannelId: channel.id, externalOrderId: order.externalOrderId }).first();
    if (existing) return false;

    const created = await tx.orm.public.ExternalOrder.create({
        businessId: channel.businessId,
        salesChannelId: channel.id,
        externalOrderId: order.externalOrderId,
        orderedAt: order.orderedAt,
    });

    for (const line of lines) {
        await tx.orm.public.ExternalOrderItem.create({
        businessId: channel.businessId,
        orderId: created.id,
        externalLineItemId: line.externalLineItemId,
        quantity: line.quantity,
        unitPrice: toDecimal(line.unitPrice, 2),
        title: line.title,
        ...(line.sku ? { sku: line.sku } : {}),
        ...(line.productId ? { productId: line.productId } : {}),
        ...(line.unitCost !== null ? { unitCost: toDecimal(line.unitCost, 2) } : {}),
        });
    }
    return true;
}