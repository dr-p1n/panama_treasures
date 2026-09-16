'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AppImage from '@/components/ui/AppImage';
import { useLanguage } from '@/context/LanguageContext';
import { useDemo } from '../DemoState';
import { computeKpis, generateEnquiries, type Enquiry } from '../enquiries';
import { C, money, shortDate } from '../ui';

// Reports + insights, in the order docs/tracking-reports-insights-spec.md sets:
// enquiry tracking is the foundation, reports are parity, insights are the sale.
// Every card names the table and column it comes from — the spec asks for that
// explicitly so the panel can be explained in a meeting without opening code.

const WINDOWS = [7, 30, 90] as const;

export default function PortalInsights() {
  const { t, lang } = useLanguage();
  const { base } = useDemo();
  const [windowDays, setWindowDays] = useState<(typeof WINDOWS)[number]>(30);

  // Generated after mount: the sample set is keyed off the current time, and
  // building it during SSR would hand the client different numbers to hydrate.
  const [enquiries, setEnquiries] = useState<Enquiry[] | null>(null);
  useEffect(() => setEnquiries(generateEnquiries(base)), [base]);

  const kpis = useMemo(
    () => (enquiries ? computeKpis(enquiries, base, windowDays) : null),
    [enquiries, base, windowDays]
  );

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <style>{INSIGHTS_CSS}</style>

      <header style={{ display: 'flex', gap: '12px', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'end' }}>
        <div>
          <h1 style={{ fontSize: '1.3rem', margin: '0 0 4px' }}>
            {t('Consultas, reportes e insights', 'Enquiries, reports and insights')}
          </h1>
          <p style={{ color: C.muted, fontSize: '0.82rem', margin: 0, maxWidth: '62ch', lineHeight: 1.5 }}>
            {t(
              'Cada botón de WhatsApp del sitio ya pasa por /api/go/whatsapp y sabe de qué pieza salió. Esto es lo que se puede leer una vez que esos clics se guardan.',
              'Every WhatsApp button on the site already routes through /api/go/whatsapp and knows which piece it came from. This is what those clicks can be read as, once they are stored.'
            )}
          </p>
        </div>
        <div className="pt-window">
          {WINDOWS.map((days) => (
            <button
              key={days}
              type="button"
              className={days === windowDays ? 'on' : ''}
              onClick={() => setWindowDays(days)}
            >
              {days} {t('días', 'days')}
            </button>
          ))}
        </div>
      </header>

      <p className="pt-source-warning">
        {t(
          'Datos de muestra. La tabla «enquiries» (db/schema.sql) todavía no existe: falta crear la base D1 y el binding DB en Cloudflare. Hasta entonces los clics no se guardan y estos números son simulados — la forma de las filas y las consultas son las reales.',
          'Sample data. The “enquiries” table (db/schema.sql) does not exist yet: the D1 database and the DB binding still have to be created in Cloudflare. Until then clicks are not stored and these figures are simulated — the row shape and the queries behind them are the real ones.'
        )}
      </p>

      {!kpis ? (
        <p style={{ color: C.muted, fontSize: '0.85rem' }}>{t('Calculando…', 'Calculating…')}</p>
      ) : (
        <>
          <section className="pt-kpi-grid">
            <Kpi
              label={t('Consultas', 'Enquiries')}
              value={String(kpis.total)}
              note={t(`${kpis.withItem} ligadas a una pieza`, `${kpis.withItem} tied to a piece`)}
              source="enquiries.created_at"
            />
            <Kpi
              label={t('Conversión a venta', 'Conversion to sale')}
              value={kpis.conversionRate === null ? '—' : `${Math.round(kpis.conversionRate * 100)}%`}
              value2={`${kpis.sold}/${kpis.resolved}`}
              note={t('sobre consultas ya resueltas', 'of enquiries already resolved')}
              source="enquiries.sold"
              tone={C.ok}
            />
            <Kpi
              label={t('Consulta → venta', 'Enquiry → sale')}
              value={kpis.medianDaysToSale === null ? '—' : `${kpis.medianDaysToSale.toFixed(1)} ${t('días', 'days')}`}
              note={t('mediana', 'median')}
              source="enquiries.sold_at − created_at"
            />
            <Kpi
              label={t('Tiempo de respuesta', 'Reply time')}
              value={
                kpis.medianReplyMinutes === null
                  ? '—'
                  : kpis.medianReplyMinutes < 90
                    ? `${Math.round(kpis.medianReplyMinutes)} min`
                    : `${(kpis.medianReplyMinutes / 60).toFixed(1)} h`
              }
              note={t('mediana', 'median')}
              source={t('requiere columna responded_at', 'needs a responded_at column')}
              pending
            />
            <Kpi
              label={t('Sin responder', 'Unanswered')}
              value={String(kpis.unanswered)}
              note={t(
                `${Math.round((kpis.unanswered / Math.max(1, kpis.total)) * 100)}% de las consultas`,
                `${Math.round((kpis.unanswered / Math.max(1, kpis.total)) * 100)}% of enquiries`
              )}
              source={t('requiere columna responded_at', 'needs a responded_at column')}
              tone={C.error}
              pending
            />
            <Kpi
              label={t('Valor de lo vendido', 'Value sold')}
              value={money(kpis.revenue)}
              note={t('precio de lista de las piezas cerradas', 'list price of the pieces closed')}
              source="enquiries.sold = 1 ⨝ watches.priceUsd"
              tone={C.gold}
            />
          </section>

          <section className="pt-panel">
            <PanelHead
              title={t('Consultas por día', 'Enquiries per day')}
              source="SELECT date(created_at), count(*) FROM enquiries GROUP BY 1"
            />
            <DailyChart kpis={kpis} lang={lang} />
            <Legend />
          </section>

          <div className="pt-two-col">
            <section className="pt-panel">
              <PanelHead
                title={t('Piezas que más consultas generan', 'Pieces drawing the most enquiries')}
                source="GROUP BY enquiries.item_id"
              />
              <ul className="pt-top-list">
                {kpis.topItems.map((entry) => (
                  <li key={entry.watch.id}>
                    <div className="pt-thumb">
                      <AppImage
                        src={entry.watch.images[0]}
                        alt={`${entry.watch.brand} ${entry.watch.model}`}
                        fill
                        sizes="44px"
                        className="object-cover"
                      />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{entry.watch.brand}</div>
                      <div style={{ fontSize: '0.7rem', color: C.muted }}>
                        {entry.watch.model} · {money(entry.watch.priceUsd)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{entry.count}</div>
                      <div style={{ fontSize: '0.65rem', color: entry.sold ? C.ok : C.faint }}>
                        {entry.sold} {t('venta(s)', 'sale(s)')}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="pt-panel">
              <PanelHead
                title={t('De dónde sale la consulta', 'Where the enquiry comes from')}
                source="GROUP BY enquiries.channel"
              />
              <ul className="pt-bars">
                {kpis.byChannel.map((entry) => (
                  <li key={entry.channel}>
                    <span className="pt-bar-label">{entry.channel}</span>
                    <span className="pt-bar-track">
                      <span
                        className="pt-bar-fill"
                        style={{ width: `${(entry.count / kpis.byChannel[0].count) * 100}%` }}
                      />
                    </span>
                    <span className="pt-bar-value">{entry.count}</span>
                  </li>
                ))}
              </ul>
              <p className="pt-foot">
                {t(
                  'card = botón en la grilla · product-detail = ficha de la pieza · float = botón flotante · compare = comparador',
                  'card = grid button · product-detail = the piece’s page · float = floating button · compare = comparison tray'
                )}
              </p>
            </section>
          </div>

          <section className="pt-panel">
            <PanelHead
              title={t('Inventario y demanda por marca', 'Inventory and demand by brand')}
              source={t(
                'watches.ts (inventario) + enquiries (actividad)',
                'watches.ts (inventory) + enquiries (activity)'
              )}
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="pt-table">
                <thead>
                  <tr>
                    <th>{t('Marca', 'Brand')}</th>
                    <th>{t('Piezas', 'Listings')}</th>
                    <th>{t('Valor disponible', 'Value available')}</th>
                    <th>{t('Consultas', 'Enquiries')}</th>
                    <th>{t('Ventas', 'Sales')}</th>
                    <th>{t('Consultas por pieza', 'Enquiries per listing')}</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.byBrand.map((row) => (
                    <tr key={row.brand}>
                      <td style={{ fontWeight: 600 }}>{row.brand}</td>
                      <td>{row.listings}</td>
                      <td>{money(row.stockValue)}</td>
                      <td>{row.enquiries}</td>
                      <td style={{ color: row.sold ? C.ok : C.faint }}>{row.sold}</td>
                      <td>{(row.enquiries / Math.max(1, row.listings)).toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="pt-panel">
            <PanelHead
              title={t('Clientes que vuelven', 'Customers who come back')}
              source={t('requiere una columna nueva', 'needs one new column')}
            />
            <div className="pt-kpi-grid">
              <Kpi
                label={t('Personas que escribieron', 'People who wrote in')}
                value={String(kpis.customers)}
                source="enquiries.customer_ref"
                pending
              />
              <Kpi
                label={t('Escribieron más de una vez', 'Wrote more than once')}
                value={`${Math.round((kpis.repeatCustomers / Math.max(1, kpis.customers)) * 100)}%`}
                note={`${kpis.repeatCustomers} ${t('personas', 'people')}`}
                source="enquiries.customer_ref"
                pending
              />
              <Kpi
                label={t('Valor promedio por comprador', 'Average value per buyer')}
                value={kpis.averageBuyerValue === null ? '—' : money(Math.round(kpis.averageBuyerValue))}
                note={t(
                  `${kpis.buyers} de ${kpis.customers} compraron`,
                  `${kpis.buyers} of ${kpis.customers} bought`
                )}
                source="enquiries.customer_ref ⨝ watches.priceUsd"
                pending
              />
            </div>
            <p className="pt-foot" style={{ color: C.pending }}>
              {t(
                'Honestidad sobre el dato: db/schema.sql no guarda hoy quién escribió, sólo qué pieza y cuándo. Estos tres números necesitan una columna adicional (customer_ref, el número de WhatsApp en forma de hash) — es una línea de esquema, pero hay que decidirla antes de prometer retención.',
                'Straight about the data: db/schema.sql does not record who wrote in today, only which piece and when. These three figures need one more column (customer_ref, the WhatsApp number as a hash) — one line of schema, but it has to be agreed before retention is promised.'
              )}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function PanelHead({ title, source }: { title: string; source: string }) {
  return (
    <div style={{ marginBottom: '12px' }}>
      <h2 style={{ fontSize: '0.92rem', margin: 0 }}>{title}</h2>
      <code style={{ fontSize: '0.66rem', color: C.faint }}>{source}</code>
    </div>
  );
}

function Kpi({
  label,
  value,
  value2,
  note,
  source,
  tone,
  pending,
}: {
  label: string;
  value: string;
  value2?: string;
  note?: string;
  source: string;
  tone?: string;
  pending?: boolean;
}) {
  return (
    <div className="pt-kpi">
      <div style={{ fontSize: '0.68rem', color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {label}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '7px', marginTop: '4px' }}>
        <span style={{ fontSize: '1.45rem', fontWeight: 700, color: tone ?? C.text }}>{value}</span>
        {value2 && <span style={{ fontSize: '0.72rem', color: C.faint }}>{value2}</span>}
      </div>
      {note && <div style={{ fontSize: '0.7rem', color: C.muted, marginTop: '2px' }}>{note}</div>}
      <div
        style={{
          fontSize: '0.63rem',
          color: pending ? C.pending : C.faint,
          marginTop: '8px',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        }}
      >
        {source}
      </div>
    </div>
  );
}

function DailyChart({ kpis, lang }: { kpis: NonNullable<ReturnType<typeof computeKpis>>; lang: 'es' | 'en' }) {
  const max = Math.max(1, ...kpis.daily.map((d) => d.count));
  const width = Math.max(320, kpis.daily.length * 12);
  const height = 120;
  const barWidth = width / kpis.daily.length;

  return (
    <svg viewBox={`0 0 ${width} ${height + 18}`} style={{ width: '100%', height: 'auto' }} role="img">
      {kpis.daily.map((point, index) => {
        const barHeight = (point.count / max) * height;
        const soldHeight = (point.sold / max) * height;
        const x = index * barWidth;
        return (
          <g key={point.day}>
            <rect
              x={x + 1}
              y={height - barHeight}
              width={Math.max(1.5, barWidth - 2)}
              height={barHeight}
              fill={C.gold}
              opacity={0.45}
            />
            {soldHeight > 0 && (
              <rect
                x={x + 1}
                y={height - soldHeight}
                width={Math.max(1.5, barWidth - 2)}
                height={soldHeight}
                fill={C.ok}
              />
            )}
          </g>
        );
      })}
      <line x1={0} y1={height} x2={width} y2={height} stroke={C.border} />
      <text x={0} y={height + 14} fill={C.faint} fontSize="9">
        {shortDate(kpis.daily[0].day, lang)}
      </text>
      <text x={width} y={height + 14} fill={C.faint} fontSize="9" textAnchor="end">
        {shortDate(kpis.daily[kpis.daily.length - 1].day, lang)}
      </text>
    </svg>
  );
}

function Legend() {
  const { t } = useLanguage();
  return (
    <div style={{ display: 'flex', gap: '16px', fontSize: '0.7rem', color: C.muted, marginTop: '6px' }}>
      <span>
        <i style={{ background: C.gold, opacity: 0.45 }} className="pt-swatch" /> {t('Consultas', 'Enquiries')}
      </span>
      <span>
        <i style={{ background: C.ok }} className="pt-swatch" /> {t('Terminaron en venta', 'Closed as a sale')}
      </span>
    </div>
  );
}

const INSIGHTS_CSS = `
  .pt-panel { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 16px 18px; }
  .pt-window { display: inline-flex; border: 1px solid ${C.border}; border-radius: 4px; overflow: hidden; }
  .pt-window button {
    background: transparent; border: 0; color: ${C.muted}; font-size: 0.72rem; padding: 6px 12px; cursor: pointer;
  }
  .pt-window button.on { background: ${C.gold}; color: #1a1917; font-weight: 700; }
  .pt-source-warning {
    margin: 0; font-size: 0.74rem; line-height: 1.5; color: ${C.muted};
    background: ${C.panelAlt}; border-left: 2px solid ${C.pending}; border-radius: 3px; padding: 10px 12px;
  }
  .pt-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
  .pt-kpi { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 13px 15px; }
  .pt-panel .pt-kpi { background: ${C.panelAlt}; }
  .pt-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
  .pt-top-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .pt-top-list li {
    display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center;
    background: ${C.panelAlt}; border-radius: 4px; padding: 7px 9px;
  }
  .pt-thumb { position: relative; width: 44px; height: 44px; border-radius: 3px; overflow: hidden; background: #111; }
  .pt-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; }
  .pt-bars li { display: grid; grid-template-columns: 96px 1fr 34px; gap: 8px; align-items: center; font-size: 0.72rem; }
  .pt-bar-label { color: ${C.muted}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pt-bar-track { background: ${C.panelAlt}; border-radius: 2px; height: 10px; overflow: hidden; }
  .pt-bar-fill { display: block; height: 100%; background: ${C.gold}; opacity: 0.6; }
  .pt-bar-value { text-align: right; color: ${C.muted}; }
  .pt-table { width: 100%; border-collapse: collapse; font-size: 0.76rem; }
  .pt-table th {
    text-align: left; color: ${C.muted}; font-weight: 500; font-size: 0.68rem;
    padding: 6px 10px 6px 0; border-bottom: 1px solid ${C.border}; white-space: nowrap;
  }
  .pt-table td { padding: 7px 10px 7px 0; border-bottom: 1px solid rgba(255,255,255,0.04); white-space: nowrap; }
  .pt-foot { font-size: 0.7rem; color: ${C.muted}; margin: 10px 0 0; line-height: 1.5; }
  .pt-swatch { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; }
`;
