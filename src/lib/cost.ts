import { db } from '../prisma/db';
import { round2 } from './helperFunctions';

const Product = db.orm.public.Product;
const Supply = db.orm.public.Supply;
const SupplyLot = db.orm.public.SupplyLot;
const BillOfMaterial = db.orm.public.BillOfMaterial;

const round4 = (n: number) => Math.round(n * 10000) / 10000;

type Lot = { id: number; qtyPurchased: unknown; qtyRemaining: unknown; totalCost: unknown; unit: string };
type RecipeItem = { supplyId: number; qtyRequired: unknown; unit: string };

export type CostLine = {
    supplyId: number;
    supply: string;
    qtyRequired: number;
    unit: string;
    unitCost: number | null;
    lineCost: number | null;

}

// how much does one unit of a supply cost
// takes most recent purchase total and devides by quantity
function latestUnitCost (lots: Lot[]): number | null {
    if (lots.length === 0) return null;
    const latest = lots.reduce((a, b) => (b.id > a.id ? b : a));
    return Number(latest.totalCost) / Number(latest.qtyPurchased);
}

// how much does product cost to make: will be used by one product version and all products
export function costProduct(
    product: { cost: unknown },
    recipe: RecipeItem[],
    names: Map<number, string>,
    lotsBySupply: Map<number, Lot[]>,
) {
// uses a manuel cost if there is not recipe
if (recipe.length === 0) {
    const manual = product.cost == null ? null : Number(product.cost);
    return {
    cost: manual,
    knownCost: manual ?? 0,
    source: 'manual' as const,
    lines: [] as CostLine[],
    missingSupplies: [] as number[],
    };
}

let knownCost = 0;
const missingSupplies: number[] = [];

const lines: CostLine[] = recipe.map((item) => {
    const unitCost = latestUnitCost(lotsBySupply.get(item.supplyId) ?? []);
    const qty = Number(item.qtyRequired);
    if (unitCost === null) missingSupplies.push(item.supplyId);
    else knownCost += qty * unitCost;

    return {
        supplyId: item.supplyId,
        supply: names.get(item.supplyId) ?? 'Unknown supply',
        qtyRequired: qty,
        unit: item.unit,
        unitCost: unitCost === null ? null : round4(unitCost),
        lineCost: unitCost === null ? null : round4(qty * unitCost),
    };
});

return {
    cost: missingSupplies.length === 0 ? knownCost : null, // ensures everything has price, if not then null
    knownCost,
    source: 'recipe' as const,
    lines,
    missingSupplies,
    };
}

// calculates one specific product cost
export async function calculateProductCost(businessId: number, productId: number) {
    const product = await Product.where({ id: productId, businessId }).first();
    if (!product) return null;

    // ACTUAL MATH HERE, return and products are here strictly so vscode will stop giving errors for my un implemented stuff
    const recipe = await BillOfMaterial.where({ productId }).all();
    
    // ensures everything is owned this specific business
    const supplies = await Promise.all(recipe.map((r) => Supply.where({ id: r.supplyId, businessId }).first()));
    const lots = await Promise.all(
        recipe.map((r, i) => (supplies[i] ? SupplyLot.where({ supplyId: r.supplyId }).all() : Promise.resolve([] as Lot[]))),
    );

    const names = new Map<number, string>();
    const lotsBySupply = new Map<number, Lot[]>();
    recipe.forEach((r, i) => {
        const supply = supplies[i];
        if (supply) {
            names.set(r.supplyId, supply.name);
            lotsBySupply.set(r.supplyId, lots[i]);
        }
    });

    return {
        product,
        cost: null as number | null,
        knownCost: 0,
        source: 'manual' as 'manual' | 'recipe',
        lines: [] as CostLine[],
        missingSupplies: [] as number[],
    };
};

// cost of every product, basically "how much does it cost to make all my items"
export async function productCosts(businessId: number) {
    const [products, supplies] = await Promise.all([
        Product.where({ businessId }).all(),
        Supply.where({ businessId }).all(),
    ]);
    const [recipes, lots] = await Promise.all([
        Promise.all(products.map((p) => BillOfMaterial.where({ productId: p.id }).all())),
        Promise.all(supplies.map((s) => SupplyLot.where({ supplyId: s.id }).all())),
    ]);

    const names = new Map(supplies.map((s) => [s.id, s.name] as const));
    const lotsBySupply = new Map(supplies.map((s, i) => [s.id, lots[i]] as const));

    return products.map((product, i) => {
        const result = costProduct(product, recipes[i], names, lotsBySupply);
        const price = Number(product.price);
        const margin = result.cost === null ? null : price - result.cost;

        return {
            productId: product.id,
            name: product.name,
            price,
            cost: result.cost === null ? null : round2(result.cost),
            margin: margin === null ? null : round2(margin),
            marginPercent: margin === null || price <= 0 ? null : Math.round((margin / price) * 1000) / 10,
            source: result.source,
            missingSupplies: result.missingSupplies,
            lines: result.lines,
        };
    });
}

// what one unit of every material costs, maybe add whats in stock
export async function materialCosts(businessId: number) {
    const supplies = await Supply.where({ businessId }).all();
    const lots = await Promise.all(supplies.map((s) => SupplyLot.where({ supplyId: s.id }).all()));

    return supplies.map((supply, i) => {
        const purchases = lots[i];
        const units = new Set(purchases.map((l) => l.unit));
        const oneUnit = units.size === 1; // unit type matching

        const latest = latestUnitCost(purchases);
        const purchased = purchases.reduce((sum, l) => sum + Number(l.qtyPurchased), 0);
        const spent = purchases.reduce((sum, l) => sum + Number(l.totalCost), 0);
        const onHand = purchases.reduce((sum, l) => sum + Number(l.qtyRemaining), 0);
        
        // valuing purchase by purchase
        const stockValue = purchases.reduce(
            (sum, l) => sum + Number(l.qtyRemaining) * (Number(l.totalCost) / Number(l.qtyPurchased)),
            0,
        );

        return {
            supplyId: supply.id,
            name: supply.name,
            unit: oneUnit ? [...units][0] : null,
            mixedUnits: units.size > 1,
            latestUnitCost: latest === null ? null : round4(latest),
            averageUnitCost: oneUnit && purchased > 0 ? round4(spent / purchased) : null,
            onHand: oneUnit ? onHand : null,
            stockValue: round2(stockValue),
            purchases: purchases.length,
        };
    });
}
