'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatDate } from '@/lib/loyalty-logic';
import { H, W, flap, newWorld, scoreOf, step, type BoardView, type ThemeConfig, type World } from '@/lib/nugget-logic';
import ClubShell, { getJson, postJson } from '../ClubShell';
import { drawWorld, makeParticles } from './draw';

// "Nugget Racing" (design: artboard NuggetGame). The game runs here; the SERVER opens every run (it gives the seed and keeps the clock) and
// closes it with the coins collected and recomputes the score. The score ("puntos") only counts for the campaign table: the game pays NO loyalty points. It opens only while the game has a live launch.
// DRAFT TEXTS (usted): Julio approves them.

const ERRORS: Record<string, string> = {
  no_session: 'Su sesión venció. Vuelva a entrar a Mi Bóveda.',
  not_live: 'Este juego no está en el arcade en este momento.',
  not_configured: 'El juego todavía no está listo. Vuelva en unos días.',
  unavailable: 'No pudimos conectar en este momento. Intente de nuevo en un minuto.',
  too_fast: 'No pudimos validar esta partida.',
  too_long: 'Esta partida duró demasiado y no se pudo validar.',
  beyond_course: 'No pudimos validar esta partida.',
  already_closed: 'Esta partida ya se había cerrado.',
};

interface Result { score: number; best: number; campaignBest: number }
type Phase = 'ready' | 'opening' | 'play' | 'closing' | 'over';

function Game() {
  const [board, setBoard] = useState<BoardView | null>(null);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<Phase>('ready');
  const [live, setLive] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [notice, setNotice] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const run = useRef<{ id: number; theme: ThemeConfig } | null>(null);
  const phaseRef = useRef<Phase>('ready');
  const parts = useRef(makeParticles());
  const themeRef = useRef<ThemeConfig | null>(null);
  const sessionBest = useRef(0);

  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  const loadBoard = useCallback(async () => {
    try {
      const { status, out } = await getJson<{ board?: BoardView }>('/api/cuenta/juego/tabla');
      if (status === 200 && out.ok && out.board) { setBoard(out.board); setError(''); if (out.board.theme) themeRef.current = out.board.theme.config; }
      else setError(ERRORS[String(out.error)] ?? ERRORS.unavailable);
    } catch { setError(ERRORS.unavailable); }
  }, []);
  useEffect(() => { loadBoard(); }, [loadBoard]);

  // The animation loop: step the physics with the elapsed time (capped, so a slow phone slows the game down instead of skipping through walls) and paint.
  useEffect(() => {
    const el = canvas.current;
    if (!el || !board?.theme) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = W * dpr; el.height = H * dpr;
    const ctx = el.getContext('2d');
    if (!ctx) return undefined;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0; let last = 0; let shown = 0;
    const idle = newWorld(0, 1, 1); idle.pipes = [];
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(2, (ts - last) / (1000 / 60)) : 1; last = ts;
      const theme = themeRef.current; if (!theme) return;
      const w = world.current;
      if (w && phaseRef.current === 'play') {
        step(w, dt);
        const sc = scoreOf(w.collected); if (sc !== shown) { shown = sc; setLive(sc); }
        if (w.dead) finish(w);
      }
      if (w) drawWorld(ctx, w, theme, parts.current, ts);
      else { idle.y = 250 + Math.sin(ts / 300) * 8; idle.vy = 0; drawWorld(ctx, idle, theme, parts.current, ts); }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.theme?.id]);

  async function finish(w: World) {
    if (phaseRef.current !== 'play') return;
    setPhaseBoth('closing');
    const r = run.current; run.current = null;
    if (!r) { setPhaseBoth('over'); return; }
    try {
      const { status, out } = await postJson<Partial<Result>>('/api/cuenta/juego/cerrar', { runId: r.id, plata: w.collected.plata, oro: w.collected.oro, diamante: w.collected.diamante });
      if (status === 200 && out.ok) {
        const res = out as unknown as Result;
        sessionBest.current = Math.max(sessionBest.current, res.score);
        setResult(res); setNotice('');
      } else { setResult(null); setNotice(ERRORS[String(out.error)] ?? ERRORS.unavailable); }
    } catch { setResult(null); setNotice(ERRORS.unavailable); }
    setLive(scoreOf(w.collected));
    setPhaseBoth('over');
    loadBoard();
  }

  async function begin() {
    setPhaseBoth('opening'); setNotice(''); setResult(null); setLive(0);
    try {
      const { status, out } = await postJson<{ runId?: number; seed?: number; theme?: { id: string; config: ThemeConfig } }>('/api/cuenta/juego/abrir', {});
      if (status === 200 && out.ok && out.runId !== undefined && out.seed !== undefined && out.theme) {
        themeRef.current = out.theme.config;
        run.current = { id: out.runId, theme: out.theme.config };
        world.current = newWorld(out.seed, out.theme.config.top.length, out.theme.config.bottom.length);
        setPhaseBoth('play');
      } else { setNotice(ERRORS[String(out.error)] ?? ERRORS.unavailable); setPhaseBoth('ready'); world.current = null; if (out.error === 'not_live') loadBoard(); }
    } catch { setNotice(ERRORS.unavailable); setPhaseBoth('ready'); world.current = null; }
  }

  function tap() {
    const p = phaseRef.current;
    if (p === 'play' && world.current) flap(world.current);
    else if (p === 'ready' || p === 'over') begin();
  }

  if (error && !board) return <p role="alert" className="text-sm text-gold">{error}</p>;
  if (!board) return <p role="status" className="text-offwhite/60">Cargando…</p>;
  if (!board.theme) return <p className="leading-relaxed text-offwhite/70">Este juego no está en el arcade por ahora. Vuelva en la próxima campaña.</p>;
  const theme = board.theme.config;
  const best = Math.max(board.you.best, sessionBest.current);

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-offwhite/80">Puntos: <strong className="text-gold">{live}</strong></span>
        <span className="text-offwhite/60">Su récord: {best}</span>
      </div>

      <button type="button" aria-label="Volar. Toque aquí o presione la barra espaciadora." onPointerDown={(e) => { e.preventDefault(); tap(); }}
        onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(); } }}
        className="relative mx-auto block w-full max-w-[350px] overflow-hidden rounded-2xl border border-gold/30 p-0" style={{ aspectRatio: `${W} / ${H}`, touchAction: 'manipulation' }}>
        <canvas ref={canvas} role="img" aria-label={`Nugget Racing, ${board.theme.label}`} className="block h-full w-full" />
        {phase === 'ready' || phase === 'opening' ? (
          <span className="absolute inset-x-0 top-[10%] flex flex-col items-center gap-2 px-6 text-center">
            <span className="font-display text-3xl font-bold text-offwhite">{phase === 'opening' ? 'Preparando…' : 'Toca para volar'}</span>
            <span className="text-sm text-offwhite/80">{theme.hint}</span>
            <span className="mt-2 flex gap-4 text-xs text-offwhite/80"><span>Plata +1</span><span>Oro +3</span><span>Diamante +10</span></span>
          </span>
        ) : null}
        {phase === 'over' || phase === 'closing' ? (
          <span className="absolute inset-x-6 top-[14%] flex flex-col items-center gap-1 rounded-2xl border border-gold/40 bg-navy-light/95 p-5 text-center">
            <span className="text-xs text-offwhite/70">Fin de la carrera</span>
            <span className="font-display text-4xl font-bold text-gold">{result ? result.score : live} {(result ? result.score : live) === 1 ? 'punto' : 'puntos'}</span>
            {phase === 'closing' ? <span role="status" className="text-sm text-offwhite/70">Guardando su partida…</span> : null}
            {result ? <span className="text-sm leading-snug text-offwhite/90">{result.score > 0 && result.score >= result.best ? '¡Nuevo récord! ' : ''}Su puntaje cuenta para la tabla de la campaña.</span> : null}
            {notice ? <span role="alert" className="text-sm leading-snug text-gold">{notice}</span> : null}
            {phase === 'over' ? <span className="mt-1 text-sm text-offwhite/80">Toque para jugar otra vez</span> : null}
          </span>
        ) : null}
      </button>
      {notice && phase === 'ready' ? <p role="alert" className="text-center text-sm text-gold">{notice}</p> : null}

      {board.campaign ? (
        <section aria-labelledby="tabla-campana" className="rounded-2xl border border-gold/30 bg-navy-light p-5">
          <h2 id="tabla-campana" className="mb-1 text-sm font-semibold text-offwhite">Top de la campaña</h2>
          <p className="mb-1 text-xs text-offwhite/60">{board.campaign.title}{board.campaign.endsAt ? ` · hasta el ${formatDate(board.campaign.endsAt)}` : ''}</p>
          {board.prize ? <p className="mb-4 text-xs text-offwhite/60">El #1 gana: {board.prize}</p> : <div className="mb-4" />}
          {board.top.length ? (
            <ol className="space-y-2">
              {board.top.map((r) => (
                <li key={r.rank} className={`flex justify-between gap-3 text-sm ${r.you ? 'font-semibold text-gold' : 'text-offwhite/90'}`}>
                  <span>{r.rank}. {r.name}{r.you ? ' (usted)' : ''}</span><span className="text-gold">{r.score.toLocaleString('en-US')} {r.score === 1 ? 'punto' : 'puntos'}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-offwhite/60">Todavía nadie ha jugado en esta campaña. Sea el primero.</p>}
          <p className="mt-4 text-xs text-offwhite/60">
            {board.you.rank ? `Su lugar en esta campaña: #${board.you.rank.toLocaleString('en-US')} de ${board.players.toLocaleString('en-US')} ${board.players === 1 ? 'jugador' : 'jugadores'}, con ${board.you.campaignBest.toLocaleString('en-US')} ${board.you.campaignBest === 1 ? 'punto' : 'puntos'}.` : 'Todavía no está en la tabla de esta campaña.'}
            {' '}La tabla muestra solo su nombre y la inicial de su apellido.
          </p>
        </section>
      ) : (
        <section aria-labelledby="tabla-campana" className="rounded-2xl border border-gold/20 bg-navy-mid p-5">
          <h2 id="tabla-campana" className="mb-1 text-sm font-semibold text-offwhite">Top de la campaña</h2>
          <p className="text-sm leading-relaxed text-offwhite/70">La tabla se muestra solo durante una campaña. Practique ahora y compita por el primer lugar en la próxima.</p>
        </section>
      )}
    </div>
  );
}

// The arcade: every game the shop has is listed here only while it is launched in a live campaign; the team retires it when the campaign ends.
// DRAFT TEXTS (usted): Julio approves them. `/cuenta/juego` lists the live games; `/cuenta/juego?g=<id>` opens one.
interface ArcadeGame { id: string; name: string; blurb: string; campaign: { title: string; endsAt: number | null } }

function Arcade() {
  const [games, setGames] = useState<ArcadeGame[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getJson<{ games?: ArcadeGame[] }>('/api/cuenta/juego/arcade')
      .then(({ status, out }) => { if (status === 200 && out.ok && out.games) setGames(out.games); else setError(ERRORS[String(out.error)] ?? ERRORS.unavailable); })
      .catch(() => setError(ERRORS.unavailable));
  }, []);
  if (!games) return error ? <p role="alert" className="text-sm text-gold">{error}</p> : <p role="status" className="text-offwhite/60">Cargando…</p>;
  if (games.length === 0) return <p className="leading-relaxed text-offwhite/70">No hay juegos en el arcade por ahora. Vuelva en la próxima campaña: cada campaña trae un juego.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-offwhite/70">Los juegos de la campaña. Cada uno se retira cuando la campaña termina.</p>
      <ul className="space-y-3">
        {games.map((g) => (
          <li key={g.id} className="rounded-2xl border border-gold/30 bg-navy-light p-4">
            <p className="font-display text-2xl text-offwhite">{g.name}</p>
            <p className="mt-1 text-sm leading-snug text-offwhite/70">{g.blurb}</p>
            <p className="mt-2 text-xs text-gold">{g.campaign.title}{g.campaign.endsAt ? ` · hasta el ${formatDate(g.campaign.endsAt)}` : ''}</p>
            <a href={`/cuenta/juego?g=${encodeURIComponent(g.id)}`} className="mt-4 flex min-h-[50px] items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">Jugar</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Switch() {
  const [game, setGame] = useState<string | null | undefined>(undefined);
  useEffect(() => { setGame(new URLSearchParams(window.location.search).get('g')); }, []);
  if (game === undefined) return <p role="status" className="text-offwhite/60">Cargando…</p>;
  return game ? (<><a href="/cuenta/juego" className="mb-4 inline-flex min-h-[44px] items-center text-sm text-offwhite/60 underline hover:text-gold">Volver al arcade</a><Game /></>) : <Arcade />;
}

export default function JuegoClient() {
  return (
    <ClubShell active="juego" eyebrow="Panama Treasures" title="Arcade">
      {() => <Switch />}
    </ClubShell>
  );
}
