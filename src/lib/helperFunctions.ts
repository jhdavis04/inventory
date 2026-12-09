import { db } from '../prisma/db';
import { businessId } from './tenant';

// parser for ids to prevent repetitive implementation
export const parseId = (value: unknown) : number | null => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : null;
};

export const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const toDecimal = (n: number, places = 2): string => n.toFixed(2);

const sqlState = (e: unknown) => (e instanceof Error && 'sqlState' in e ? e.sqlState : undefined);
export const isDuplicate = (e: unknown) => sqlState(e) === '23505'
export const isInUse = (e: unknown) => sqlState(e) === '23503'

export function defined<T extends object>(obj: T): Partial<T> {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
};

// parses id to see if business owns specific category
export const ownsCategory = async(businessId: number, id: unknown) => {
    const n = parseId(id);
    return n !== null && (await db.orm.public.Category.where({ id: n, businessId}).first()) !== null;
};

// parses id to see if business owns specific product
export const ownsProduct = async (businessId: number, id: unknown) => {
    const n = parseId(id);
    return n !== null && (await db.orm.public.Product.where({ id: n, businessId }).first()) !== null;
};

// parses id to see if business owns specific supply
export const ownsSupply = async (businessId: number, id: unknown) => {
    const n = parseId(id);
    return n !== null && (await db.orm.public.Supply.where({ id: n, businessId }).first()) !== null;
};

// parses id to see if business owns specific channel
export const ownsChannel = async (businessId: number, id: unknown) => {
    const n = parseId(id);
    return n !== null && (await db.orm.public.SalesChannel.where({ id: n, businessId }).first()) !== null;
};