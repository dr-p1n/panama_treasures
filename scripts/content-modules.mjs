// Shared by the content pipeline: which exports of src/data/*.ts are managed by D1, how to find an
// exported literal in a TypeScript file, and how to replace just that literal.
//
// Why replace the literal instead of regenerating the file: the files carry comments (where each answer
// came from, why a list is kept apart from its page) and helper functions. Only the data changes.
import { readFileSync } from 'node:fs';

/** Exports of src/data/*.ts whose text D1 owns. `idField` names the record's own stable key, if it has one. */
export const MODULES = [
  { file: 'faqs', exports: [{ name: 'FAQS', kind: 'list', prefix: 'faq' }] },
  { file: 'about', exports: [{ name: 'COMMITMENTS', kind: 'list', idField: 'id', prefix: 'commitment' }] },
  {
    file: 'precious-metals',
    exports: [
      { name: 'WHAT_WE_BUY', kind: 'list', prefix: 'buy' },
      { name: 'DESIGNER_JEWELRY', kind: 'object' },
      { name: 'BUY_STEPS', kind: 'list', idField: 'slug', prefix: 'step' },
    ],
  },
  { file: 'articles', exports: [{ name: 'ARTICLES', kind: 'list', idField: 'slug', prefix: 'article' }] },
];

export const dataPath = (root, file) => `${root}/src/data/${file}.ts`;

/**
 * Keys for a list's records, assigned once: the record's own id/slug when it has one, else `<prefix>-NN`
 * (1-based position at the time of seeding). Duplicates get a numeric suffix.
 */
export function assignKeys(records, spec) {
  const used = new Set();
  return records.map((r, i) => {
    let key = (spec.idField && r[spec.idField]) || `${spec.prefix}-${String(i + 1).padStart(2, '0')}`;
    const base = key;
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
    used.add(key);
    return key;
  });
}

/**
 * Where the literal of `export const NAME[: Type] = <literal>;` starts and ends in `src` (end is exclusive,
 * before the semicolon). Skips strings, template literals and comments while matching brackets.
 * Returns { start, end } or null if the export is not there.
 */
export function findLiteral(src, name) {
  const head = new RegExp(`export\\s+const\\s+${name}\\b(?:\\s*:[^=]+?)?\\s*=\\s*`, 'g').exec(src);
  if (!head) return null;
  const start = head.index + head[0].length;
  const open = src[start];
  if (open !== '[' && open !== '{') return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; if (i === 0) return null; continue; }
    if (c === '[' || c === '{' || c === '(') depth++;
    else if (c === ']' || c === '}' || c === ')') {
      depth--;
      if (depth === 0) return { start, end: i + 1 };
    }
  }
  return null;
}

/** `src` with the literal of `name` replaced by `value` (as JSON; prettier makes it look like the rest). */
export function replaceLiteral(src, name, value) {
  const at = findLiteral(src, name);
  if (!at) throw new Error(`export ${name} not found`);
  return src.slice(0, at.start) + JSON.stringify(value, null, 2) + src.slice(at.end);
}

export const readText = (path) => readFileSync(path, 'utf8');

// ── prettier, so generated literals look like the rest of the file and a second run is a no-op ──
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PRETTIER_VERSION = '3.5.3'; // pinned: formatting differences between versions would show up as diffs

export function runPrettier(files) {
  if (!files.length) return;
  const local = `${REPO}/node_modules/.bin/prettier`;
  const [cmd, base] = existsSync(local) ? [local, []] : ['npx', ['--yes', `prettier@${PRETTIER_VERSION}`]];
  const r = spawnSync(cmd, [...base, '--config', `${REPO}/.prettierrc`, '--write', ...files], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`prettier failed:\n${r.stdout}\n${r.stderr}`);
}

/** Node 22.18+ (or 23.6+) runs .ts without a flag and ships node:sqlite; say so instead of failing obscurely. */
export function requireModernNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 18)) {
    throw new Error(`Node ${process.versions.node} is too old: need 22.18+ (reads .ts files and node:sqlite without flags).`);
  }
}
