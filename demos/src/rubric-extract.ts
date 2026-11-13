// Build time only: load the rubric the way the real app does (db.ts loaders), from a throwaway SQLite
// that has the Quilate branch's migrations and draft seed applied. Output is plain JSON for the demos.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadBuril, loadQuilate } from '@arqueo/db';

export async function extract(arqueoRoot: string) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync(`${arqueoRoot}/migrations`).sort()) sqlite.exec(readFileSync(`${arqueoRoot}/migrations/${f}`, 'utf8'));
  sqlite.exec(execFileSync('node', ['scripts/build-seed.mjs', 'sql'], { cwd: arqueoRoot, encoding: 'utf8' }));

  // A D1 look-alike over node:sqlite: prepare().bind().first()/all(), and batch().
  const db: any = {
    prepare(query: string) {
      let args: unknown[] = [];
      const st: any = {
        bind: (...a: unknown[]) => { args = a; return st; },
        first: async () => (sqlite.prepare(query).get(...(args as any[])) as any) ?? null,
        all: async () => ({ results: sqlite.prepare(query).all(...(args as any[])).map((r: any) => ({ ...r })) }),
        run: async () => sqlite.prepare(query).run(...(args as any[])),
      };
      return st;
    },
    batch: async (stmts: any[]) => Promise.all(stmts.map((s) => s.all())),
  };

  const tierMargin = 0.03;
  const joyeria = await loadBuril(db, 'joyeria', tierMargin);
  const reloj = await loadBuril(db, 'reloj', tierMargin);
  const quilate = await loadQuilate(db, true);
  return { quilate, buril: { joyeria, reloj } };
}
