'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useDemo } from '../DemoState';
import { C } from '../ui';
import {
  DEFAULT_HIGH,
  DEFAULT_LOW,
  DEFAULT_PADDING,
  alphaBBox,
  crop,
  hasTransparency,
  loadUpright,
  padBBox,
  sharpenAlpha,
} from './pipeline';

// Phase 3, shown honestly.
//
// Three of the five steps run for real, here in the browser, on whatever file is
// dropped in: EXIF-upright, alpha-sharpen and bbox-trim are the ported pixel
// math from scripts/process-photo.py. Background removal does not run — it needs
// the Workers AI binding that nobody has added yet — and the step says so rather
// than pretending. A catalog PNG is already transparent, so picking one shows the
// rest of the pipeline end to end.

type StepState = 'idle' | 'running' | 'done' | 'blocked' | 'skipped';

interface Step {
  key: string;
  es: string;
  en: string;
  detail: string;
  state: StepState;
  note?: string;
}

const BASE_STEPS: Step[] = [
  {
    key: 'upright',
    es: 'Orientar con EXIF y escalar',
    en: 'EXIF-upright and scale',
    detail: "createImageBitmap({ imageOrientation: 'from-image' })",
    state: 'idle',
  },
  {
    key: 'remove',
    es: 'Quitar el fondo',
    en: 'Remove the background',
    detail: "env.AI.run('@cf/briaai/RMBG-1.4')",
    state: 'idle',
  },
  {
    key: 'sharpen',
    es: `Endurecer el borde (low=${DEFAULT_LOW}, high=${DEFAULT_HIGH})`,
    en: `Sharpen the alpha edge (low=${DEFAULT_LOW}, high=${DEFAULT_HIGH})`,
    detail: 'sharpenAlpha() — port of process-photo.py',
    state: 'idle',
  },
  {
    key: 'trim',
    es: `Recortar al reloj con ${DEFAULT_PADDING}px de margen`,
    en: `Trim to the watch with ${DEFAULT_PADDING}px padding`,
    detail: 'alphaBBox() + crop() — port of process-photo.py',
    state: 'idle',
  },
  {
    key: 'commit',
    es: 'Guardar en espera (catalog-staging)',
    en: 'Commit to staging (catalog-staging)',
    detail: 'PUT /repos/:owner/:repo/contents/public/images/watches/catalog/<slug>.png',
    state: 'idle',
  },
];

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function PortalPhotos() {
  const { t, lang } = useLanguage();
  const { live, stagePhoto } = useDemo();

  const options = useMemo(() => [...live].sort((a, b) => a.brand.localeCompare(b.brand)), [live]);
  const [slug, setSlug] = useState(options[0]?.slug ?? '');
  const watch = options.find((w) => w.slug === slug) ?? options[0];

  const [steps, setSteps] = useState<Step[]>(BASE_STEPS);
  const [before, setBefore] = useState<string | null>(null);
  const [after, setAfter] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const setStep = (key: string, patch: Partial<Step>) =>
    setSteps((prev) => prev.map((step) => (step.key === key ? { ...step, ...patch } : step)));

  async function run(blob: Blob, sourceLabel: string) {
    if (!watch) return;
    setBusy(true);
    setSteps(BASE_STEPS.map((step) => ({ ...step, state: 'idle', note: undefined })));
    setBefore(URL.createObjectURL(blob));
    setAfter(null);
    setSummary(null);

    try {
      setStep('upright', { state: 'running' });
      await delay(320);
      const { canvas, scale } = await loadUpright(blob);
      const context = canvas.getContext('2d')!;
      let image = context.getImageData(0, 0, canvas.width, canvas.height);
      setStep('upright', {
        state: 'done',
        note: `${canvas.width}×${canvas.height}px${scale < 1 ? ` (${Math.round(scale * 100)}%)` : ''}`,
      });

      setStep('remove', { state: 'running' });
      await delay(520);
      const transparent = hasTransparency(image);
      setStep('remove', {
        state: transparent ? 'skipped' : 'blocked',
        note: transparent
          ? t('la imagen ya viene recortada', 'the image already has a cut-out')
          : t(
              'requiere el binding AI de Workers en Cloudflare Pages — no está creado',
              'needs the Workers AI binding on Cloudflare Pages — not created yet'
            ),
      });

      setStep('sharpen', { state: 'running' });
      await delay(280);
      const { changed } = sharpenAlpha(image);
      context.putImageData(image, 0, 0);
      setStep('sharpen', {
        state: 'done',
        note: t(`${changed.toLocaleString()} píxeles ajustados`, `${changed.toLocaleString()} pixels adjusted`),
      });

      setStep('trim', { state: 'running' });
      await delay(280);
      image = context.getImageData(0, 0, canvas.width, canvas.height);
      const box = alphaBBox(image);
      let output = canvas;
      if (box) {
        const padded = padBBox(box, canvas.width, canvas.height);
        output = crop(canvas, padded);
        setStep('trim', { state: 'done', note: `${output.width}×${output.height}px` });
      } else {
        setStep('trim', {
          state: 'skipped',
          note: t('nada que recortar sin fondo removido', 'nothing to trim until the background is removed'),
        });
      }
      const outputUrl = output.toDataURL('image/png');
      setAfter(outputUrl);

      setStep('commit', { state: 'running' });
      await delay(380);
      stagePhoto(watch, sourceLabel);
      setStep('commit', {
        state: 'done',
        note: t('en espera, sale al promover', 'waiting on staging, ships when promoted'),
      });

      setSummary(
        t(
          `Listo. La foto quedó en espera para ${watch.brand} ${watch.model}.`,
          `Done. The photo is waiting on staging for ${watch.brand} ${watch.model}.`
        )
      );
    } finally {
      setBusy(false);
    }
  }

  async function runCatalogSample() {
    if (!watch) return;
    const response = await fetch(watch.images[0]);
    const blob = await response.blob();
    await run(blob, t('foto del catálogo', 'catalog photo'));
  }

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <style>{PHOTO_CSS}</style>

      <header>
        <h1 style={{ fontSize: '1.3rem', margin: '0 0 4px' }}>
          {t('Fotos del catálogo', 'Catalog photos')}
        </h1>
        <p style={{ color: C.muted, fontSize: '0.82rem', margin: 0, maxWidth: '66ch', lineHeight: 1.5 }}>
          {t(
            'Hoy una foto nueva pasa por un script en una computadora. Esto es el mismo proceso dentro del panel: la foto del mostrador entra, sale recortada sobre fondo transparente y queda en espera junto al resto de los cambios.',
            'Today a new photo goes through a script on someone’s computer. This is the same process inside the panel: a counter photo goes in, comes out cut out on a transparent background, and waits on staging with every other change.'
          )}
        </p>
      </header>

      <section className="pt-panel">
        <div className="pt-photo-controls">
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.7rem', color: C.muted }}>
            {t('Pieza', 'Piece')}
            <select value={slug} onChange={(e) => setSlug(e.target.value)} className="pt-select">
              {options.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.brand} — {option.model} ({option.reference})
                </option>
              ))}
            </select>
          </label>

          <button type="button" className="pt-btn primary" disabled={busy} onClick={runCatalogSample}>
            {t('Procesar la foto actual', 'Process the current photo')}
          </button>
          <button
            type="button"
            className="pt-btn"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            {t('Subir una foto…', 'Upload a photo…')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run(file, file.name);
              e.target.value = '';
            }}
          />
        </div>

        <ol className="pt-steps">
          {steps.map((step) => (
            <li key={step.key} className={`state-${step.state}`}>
              <span className="mark">
                {step.state === 'done'
                  ? '✓'
                  : step.state === 'running'
                    ? '•'
                    : step.state === 'blocked'
                      ? '!'
                      : step.state === 'skipped'
                        ? '–'
                        : '·'}
              </span>
              <span className="label">{lang === 'es' ? step.es : step.en}</span>
              <code>{step.detail}</code>
              {step.note && <span className="note">{step.note}</span>}
            </li>
          ))}
        </ol>

        {summary && <p style={{ margin: '12px 0 0', fontSize: '0.78rem', color: C.ok }}>{summary}</p>}
      </section>

      <section className="pt-two-col">
        <figure className="pt-panel pt-figure">
          <figcaption>{t('Entra', 'In')}</figcaption>
          <div className="pt-preview">{before && <img src={before} alt="" />}</div>
        </figure>
        <figure className="pt-panel pt-figure">
          <figcaption>{t('Sale', 'Out')}</figcaption>
          <div className="pt-preview checker">{after && <img src={after} alt="" />}</div>
        </figure>
      </section>

      <p className="pt-note">
        {t(
          'Qué falta para que esto corra en el panel real: el binding AI de Workers en el proyecto de Cloudflare Pages. El recorte fino y el margen ya están portados y son los que acaba de ver correr; el único paso que no corre aquí es quitar el fondo.',
          'What this needs to run in the real panel: the Workers AI binding on the Cloudflare Pages project. The edge-sharpening and the trim are already ported — those are the steps you just watched run. The only step that does not run here is removing the background.'
        )}
      </p>
    </div>
  );
}

const PHOTO_CSS = `
  .pt-panel { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 16px 18px; }
  .pt-photo-controls { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; margin-bottom: 14px; }
  .pt-select {
    background: ${C.panelAlt}; border: 1px solid ${C.border}; color: ${C.text};
    border-radius: 4px; padding: 7px 9px; font-size: 0.8rem; min-width: 260px; max-width: 100%;
  }
  .pt-btn {
    background: transparent; border: 1px solid ${C.border}; color: ${C.text};
    border-radius: 4px; padding: 8px 14px; font-size: 0.78rem; cursor: pointer;
  }
  .pt-btn.primary { background: ${C.gold}; border-color: ${C.gold}; color: #1a1917; font-weight: 600; }
  .pt-btn:disabled { opacity: 0.5; cursor: default; }
  .pt-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; }
  .pt-steps li {
    display: grid; grid-template-columns: 16px minmax(180px, auto) 1fr; gap: 10px;
    align-items: baseline; font-size: 0.78rem; color: ${C.faint};
  }
  .pt-steps li .mark { color: ${C.faint}; }
  .pt-steps li.state-done { color: ${C.text}; }
  .pt-steps li.state-done .mark { color: ${C.ok}; }
  .pt-steps li.state-running { color: ${C.pending}; }
  .pt-steps li.state-running .mark { color: ${C.pending}; }
  .pt-steps li.state-blocked { color: ${C.pending}; }
  .pt-steps li.state-blocked .mark { color: ${C.error}; }
  .pt-steps li.state-skipped { color: ${C.muted}; }
  .pt-steps code { font-size: 0.66rem; color: ${C.faint}; grid-column: 3; }
  .pt-steps .note { grid-column: 2 / -1; font-size: 0.7rem; color: ${C.muted}; }
  .pt-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .pt-figure { margin: 0; }
  .pt-figure figcaption { font-size: 0.68rem; color: ${C.muted}; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 8px; }
  .pt-preview {
    height: 260px; border-radius: 4px; background: ${C.panelAlt};
    display: flex; align-items: center; justify-content: center; overflow: hidden;
  }
  .pt-preview img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .pt-preview.checker {
    background-color: #1c1b19;
    background-image:
      linear-gradient(45deg, rgba(255,255,255,0.05) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(255,255,255,0.05) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.05) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.05) 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
  .pt-note {
    margin: 0; font-size: 0.75rem; line-height: 1.55; color: ${C.muted};
    background: ${C.panelAlt}; border-left: 2px solid ${C.pending}; border-radius: 3px; padding: 10px 12px;
  }
`;
