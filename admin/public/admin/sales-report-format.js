// Ventas → reporte, pure (no DOM): how the numbers are written. Spanish, "usted". A missing ratio is "—", never 0.
const MONTH_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** '2026-12-07' → "7–13 dic" (or "30 nov–6 dic" across a month). */
export function weekLabel(monday) {
  const a = new Date(`${monday}T00:00:00Z`); const b = new Date(a.getTime() + 6 * 86_400_000);
  const db = `${b.getUTCDate()} ${MONTH_ES[b.getUTCMonth()]}`;
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${db}` : `${a.getUTCDate()} ${MONTH_ES[a.getUTCMonth()]}–${db}`;
}

/** Dollars: whole when whole, cents otherwise ($1,250 · $45.50). */
export const usd = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
/** Money or "—" when there is none (0 / null). */
export const usdOrDash = (n) => (n ? usd(n) : '—');
/** "2 · $12,500" for a count with its money; "—" when nothing was sold. */
export const countUsd = (k) => (k && k.n ? `${k.n} · ${usd(k.usd)}` : '—');
/** The ROAS as "3.2×"; "—" without a ratio. */
export const roasText = (r) => (r == null ? '—' : `${Number(r).toLocaleString('en-US', { maximumFractionDigits: 2 })}×`);

/** The body of PUT /sales-report/ad-spend for one typed cell. An empty box clears the cell. */
export const adSpendBody = (weekStart, platform, raw) => ({ weekStart, platform, amountUsd: String(raw ?? '').trim() === '' ? null : Number(String(raw).trim()) });

export const REPORT_PERIODS = [[4, '4 semanas'], [12, '12 semanas'], [26, '6 meses']];

export const SALES_TEXT = {
  adError: 'Escriba el gasto en dólares enteros, por ejemplo 350, o deje la casilla vacía para borrarlo.',
  platformError: 'Escriba el nombre de la plataforma (al menos 2 letras), por ejemplo Meta o Google.',
  notReady: 'Esta parte todavía no está activada en esta base de datos (falta la migración de ventas).',
};
