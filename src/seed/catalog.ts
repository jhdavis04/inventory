export const DEMO = {
    email: 'demo@example.com',
    password: 'demo-password-123',
    businessName: 'Wildflower Candle Co.',
    timezone: 'America/Chicago',
    siteName: 'wildflowercandles.example',
    siteApiKey: 'demo-website-key-0001', // fixed key for demo
};

export type SupplyDef = { key: string; name: string; unit: string; lotQty: number; unitCost: number };

export const SUPPLIES: SupplyDef[] = [
    { key: 'wax', name: 'Soy wax', unit: 'oz', lotQty: 500, unitCost: 0.09 },
    { key: 'fragrance', name: 'Fragrance oil', unit: 'oz', lotQty: 32, unitCost: 1.1 },
    { key: 'jar', name: 'Candle jar (8 oz)', unit: 'each', lotQty: 24, unitCost: 1.25 },
    { key: 'wick', name: 'Cotton wick', unit: 'each', lotQty: 100, unitCost: 0.12 },
    { key: 'soda', name: 'Baking soda', unit: 'oz', lotQty: 320, unitCost: 0.04 },
    { key: 'citric', name: 'Citric acid', unit: 'oz', lotQty: 160, unitCost: 0.14 },
    { key: 'soapbase', name: 'Oatmeal soap base', unit: 'oz', lotQty: 320, unitCost: 0.22 },
    { key: 'shea', name: 'Shea butter', unit: 'oz', lotQty: 160, unitCost: 0.55 },
    { key: 'eucalyptus', name: 'Eucalyptus oil', unit: 'oz', lotQty: 16, unitCost: 1.8 },
];

export type ProductDef = {
    key: string;
    name: string;
    sku: string;
    category: string;
    price: number;
    weight: number;
    holidayWeight?: number;
    recipe: { supply: string; qty: number }[];
    manualCost?: number;
    batchSize?: number;
    reorderBelow?: number;
    createdDay?: number;
};

const candle = (extra: { supply: string; qty: number }) => [
    { supply: 'wax', qty: 8 }, extra, { supply: 'jar', qty: 1 }, { supply: 'wick', qty: 1 },
];
const bomb = [{ supply: 'soda', qty: 4 }, { supply: 'citric', qty: 2 }, { supply: 'fragrance', qty: 0.15 }];

export const PRODUCTS: ProductDef[] = [
    {
        key: 'lav-candle', name: 'Lavender Candle', sku: 'CAN-LAV', category: 'Candles', price: 24, weight: 24,
        recipe: candle({ supply: 'fragrance', qty: 0.5 }), batchSize: 24, reorderBelow: 8
    },
    {
        key: 'cedar-candle', name: 'Cedar & Sage Candle', sku: 'CAN-CED', category: 'Candles', price: 26, weight: 16,
        recipe: candle({ supply: 'fragrance', qty: 0.6 }), batchSize: 24, reorderBelow: 8
    },
    {
        key: 'vanilla-candle', name: 'Vanilla Bean Candle', sku: 'CAN-VAN', category: 'Candles', price: 22, weight: 14,
        recipe: candle({ supply: 'fragrance', qty: 0.5 }), batchSize: 24, reorderBelow: 8
    },
    {
        key: 'lav-bomb', name: 'Lavender Bath Bomb', sku: 'BTH-LAV', category: 'Bath', price: 8, weight: 14,
        recipe: bomb, batchSize: 48, reorderBelow: 14
    },
    {
        key: 'citrus-bomb', name: 'Citrus Bath Bomb', sku: 'BTH-CIT', category: 'Bath', price: 8, weight: 10,
        recipe: bomb, batchSize: 48, reorderBelow: 14
    },
    {
        key: 'soap', name: 'Oatmeal Honey Soap', sku: 'SOP-OAT', category: 'Soap', price: 9.5, weight: 10,
        recipe: [{ supply: 'soapbase', qty: 4 }], batchSize: 36, reorderBelow: 10
    },
    {
        key: 'butter', name: 'Shea Body Butter', sku: 'SKN-SHE', category: 'Skincare', price: 18, weight: 3,
        recipe: [{ supply: 'shea', qty: 6 }, { supply: 'fragrance', qty: 0.2 }], batchSize: 12, reorderBelow: 4
    },
    {
        key: 'giftset', name: 'Holiday Gift Set', sku: 'GFT-SET', category: 'Gifts', price: 45, weight: 0,
        holidayWeight: 6, recipe: [], manualCost: 14, createdDay: 250
    },
    {
        key: 'eucalyptus', name: 'Eucalyptus Mint Candle', sku: 'CAN-EUC', category: 'Candles', price: 24, weight: 0,
        recipe: candle({ supply: 'eucalyptus', qty: 0.5 }), createdDay: 200
    },
];