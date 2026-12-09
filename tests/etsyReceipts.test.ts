import { describe, expect, it } from 'vitest';
import { PermanentError, moneyToNumber, receiptIdFrom } from '../src/lib/etsyReceipts';

describe('moneyToNumber', () => {
    it('turns minor units into a price', () => {
        expect(moneyToNumber({ amount: 2499, divisor: 100 })).toBe(24.99);
    });
    it('refuses a price it does not understand instead of guessing', () => {
        expect(() => moneyToNumber({ amount: '24.00', divisor: 100 })).toThrow(PermanentError);
    });

    it('refuses a fractional or negative amount', () => {
        expect(() => moneyToNumber({ amount: 24.5, divisor: 100 })).toThrow(PermanentError);
        expect(() => moneyToNumber({ amount: -100, divisor: 100 })).toThrow(PermanentError);
    });
    it('accepts a digits-only string amount', () => {
        expect(moneyToNumber({ amount: '2499', divisor: 100 })).toBe(24.99);
    });
    it('refuses a missing divisor', () => {
        expect(() => moneyToNumber({ amount: 2499, divisor: 0 })).toThrow(PermanentError);
    });

});

describe('receiptIdFrom', () => {
    const ok = 'https://api.etsy.com/v3/application/shops/123/receipts/456';
    it('extracts the receipt id', () => expect(receiptIdFrom(ok, '123')).toBe('456'));
    it('rejects a different shop', () => expect(() => receiptIdFrom(ok, '999')).toThrow(PermanentError));
    it('rejects a different host', () => {
        expect(() => receiptIdFrom('https://evil.example/v3/application/shops/123/receipts/456', '123')).toThrow();
    });
    it('rejects extra path or query tricks', () => {
        expect(() => receiptIdFrom(`${ok}/../../x`, '123')).toThrow();
        expect(() => receiptIdFrom(`${ok}?x=1`, '123')).toThrow();
    });
});


