const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function money(value: number | string | null | undefined): string {
	if (value === null || value === undefined || value === '') return '—';
	const n = Number(value);
	return Number.isNaN(n) ? '—' : usd.format(n);
}

export const percent = (n: number | null | undefined) =>
	n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n}%`;

export const dateTime = (iso: string) => new Date(iso).toLocaleString();
export const dateOnly = (iso: string) => new Date(iso).toLocaleDateString();

const unitUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function unitMoney(value: number | string | null | undefined): string {
	if (value === null || value === undefined || value === '') return '—';
	const n = Number(value);
	return Number.isNaN(n) ? '—' : unitUsd.format(n);
}