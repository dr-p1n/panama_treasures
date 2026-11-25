// The invite-only VIP menu, pure: the code format, its hash and the handler that opens the menu. No imports on purpose, so `node --test`
// runs it without Next (scripts/test-vip.mjs). A code opens the menu only while its invite is neither revoked nor expired, and every
// refusal looks the same, so nobody can tell a wrong code from a revoked one. Nothing here reads or stores an IP address.

/** Crockford base32 without I, L, O, U: what the shop reads out loud or types without doubt. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 12; // 60 bits

/** What a person typed or pasted -> the canonical code (upper case, no dashes or spaces, look-alikes folded), or '' when it cannot be one. */
export function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === CODE_LENGTH && [...s].every((c) => ALPHABET.includes(c)) ? s : '';
}

/** "K7QM-2WXP-9DRT" for display. */
export const formatCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1-');

export async function hashCode(code: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pt-vip:${code}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results?: T[] }>;
    };
  };
}

export interface MenuEntry {
  id: number;
  kind: 'piece' | 'offer';
  titleEs: string;
  titleEn: string;
  bodyEs: string;
  bodyEn: string;
  priceUsd: number | null;
  image: string;
  /** Reserved pieces: the watch's own details and the last day of the reservation (unix ms), so the page can say "reserved for you until...". */
  itemKind: 'watch' | 'jewelry' | 'gem';
  brand: string;
  model: string;
  reference: string;
  movement: string;
  caseSizeMm: number;
  hasBox: boolean;
  hasPapers: boolean;
  reservedUntil: number | null;
}

export interface Invite {
  id: number;
}

/** The invite a code opens, or null (unknown, revoked, expired and malformed all look alike). */
export async function findInvite(db: Db, rawCode: unknown, now: number): Promise<Invite | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const row = await db
    .prepare(`SELECT id FROM vip_invites WHERE code_hash = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`)
    .bind(await hashCode(code), now)
    .first<{ id: number }>();
  return row ? { id: Number(row.id) } : null;
}

export interface MenuResult {
  status: number;
  body: { ok: boolean; error?: string; entries?: MenuEntry[] };
}

/** Open the menu: the active entries in the shop's order, minus every reservation whose last day has passed. A wrong, revoked or expired code is one and the same 404. */
export async function handleMenu(args: { code: unknown; db: Db | undefined; now: number }): Promise<MenuResult> {
  const { code, db, now } = args;
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    const invite = await findInvite(db, code, now);
    if (!invite) return { status: 404, body: { ok: false, error: 'not_found' } };
    await db.prepare(`UPDATE vip_invites SET uses = uses + 1, last_seen_at = ? WHERE id = ?`).bind(now, invite.id).run();
    const rows = await db
      .prepare(
        `SELECT id, kind, title_es, title_en, body_es, body_en, price_usd, image, item_kind, brand, model, reference, movement, case_size_mm, has_box, has_papers, reserved_until
         FROM vip_entries WHERE active = 1 AND (reserved_until IS NULL OR reserved_until > ?) ORDER BY sort, id`,
      )
      .bind(now)
      .all<Record<string, unknown>>();
    const entries: MenuEntry[] = (rows.results ?? []).map((r) => ({
      id: Number(r.id),
      kind: r.kind === 'offer' ? 'offer' : 'piece',
      titleEs: String(r.title_es ?? ''),
      titleEn: String(r.title_en ?? ''),
      bodyEs: String(r.body_es ?? ''),
      bodyEn: String(r.body_en ?? ''),
      priceUsd: r.price_usd == null ? null : Number(r.price_usd),
      image: String(r.image ?? ''),
      itemKind: r.item_kind === 'jewelry' || r.item_kind === 'gem' ? r.item_kind : 'watch',
      brand: String(r.brand ?? ''),
      model: String(r.model ?? ''),
      reference: String(r.reference ?? ''),
      movement: String(r.movement ?? ''),
      caseSizeMm: Number(r.case_size_mm ?? 0),
      hasBox: Number(r.has_box ?? 0) === 1,
      hasPapers: Number(r.has_papers ?? 0) === 1,
      reservedUntil: r.reserved_until == null ? null : Number(r.reserved_until),
    }));
    return { status: 200, body: { ok: true, entries } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } }; // never echo a database error
  }
}
