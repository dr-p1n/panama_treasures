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

export const REPORT_PERIODS = [[4, '4 semanas'], [12, '12 semanas'], [26, '6 meses']];

export const SALES_TEXT = {
  caption: 'Una fila por semana, de lunes a domingo (hora de Panamá). La más reciente arriba. El gasto sale de lo que se anota en cada campaña (Campañas → Resultados).',
  formulas: 'Total vendido = relojes + joyería y gemas + coleccionables (al precio de cada venta) + lingotes comprados. Costo por venta = gasto en anuncios ÷ piezas vendidas. Costo por cliente nuevo = gasto ÷ compradores cuya primera compra cae esa semana. ROAS = total vendido ÷ gasto en anuncios.',
  lingotes: 'Lingotes comprados salen en «—» hasta que entren los pagos.',
  noSpend: 'Gasto en anuncios «—»: todavía no se anotó gasto en ninguna campaña de ese periodo, así que no hay costo por venta ni ROAS.',
  estimated: (n) => `${n} ${n === 1 ? 'venta no tiene' : 'ventas no tienen'} el precio cobrado confirmado (o son anteriores al registro): aquí cuentan con su precio de lista. Confírmelo en Campañas → Resultados o al marcar la pieza Vendida.`,
  noBuyer: '«Sin comprador»: ventas sin comprador anotado. No cuentan como clientes nuevos. Se anota con «Anotar o cambiar el comprador» en la pieza.',
};
