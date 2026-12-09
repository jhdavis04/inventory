import { describe, expect, it } from 'vitest';
import { buildStock, stockStatus } from '../src/lib/stockMath';

const candle = { id: 1, name: 'Candle', sku: 'CAN-1', lowStockAt: 5 };

describe('stock on hand', () => {
    it('is made minus sold plus adjustments', () => {
        const [row] = buildStock(
            [candle],
            [{ productId: 1, qtyMade: 10 }, { productId: 1, qtyMade: 5 }],
            [{ productId: 1, quantity: 4 }],
            [{ productId: 1, quantityChange: -2 }],
        );
        expect(row.onHand).toBe(9);
        expect(row.status).toBe('ok');
    });

    it('ignores sold items that are not matched to a product', () => {
        const [row] = buildStock([candle], [{ productId: 1, qtyMade: 10 }], [{ productId: null, quantity: 50 }], []);
        expect(row.onHand).toBe(10);
    });

    it('reports every status', () => {
        expect(stockStatus(-3, 5)).toBe('oversold');
        expect(stockStatus(0, 5)).toBe('out');
        expect(stockStatus(5, 5)).toBe('low');
        expect(stockStatus(6, 5)).toBe('ok');
        expect(stockStatus(1, 0)).toBe('ok');
    });
});
