#!/usr/bin/env node
// In-memory stand-in for the slice of the GitHub API that src/lib/github-catalog.ts
// uses. Seeded from the real repo files so the admin endpoints are exercised
// against the actual catalog CSV. Used by scripts/test-admin-api.mjs.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const CSV_PATH = JSON.parse(readFileSync(join(REPO, 'scripts/_catalog-source.json'), 'utf8')).csv;
const OVERRIDES_PATH = 'scripts/_status-overrides.json';

export function startMockGitHub(port = 8791) {
  const state = {
    branches: new Set(['main']),
    files: new Map(),
    commits: [],
    merges: [],
    // Set to true to make the next PUT behave as if someone else committed first.
    forceConflict: false,
  };

  const seed = (path) => state.files.set(path, readFileSync(join(REPO, path)));
  seed(CSV_PATH);
  seed(OVERRIDES_PATH);

  const sha = (buf) => createHash('sha1').update(buf).digest('hex');
  const send = (res, status, body) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(payload);
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname);
    const prefix = '/repos/dr-p1n/panama_treasures';
    if (!path.startsWith(prefix)) return send(res, 404, { message: 'wrong repo' });
    const route = path.slice(prefix.length);

    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;

    // --- branches ---
    if (req.method === 'GET' && route.startsWith('/branches/')) {
      const name = route.slice('/branches/'.length);
      return state.branches.has(name)
        ? send(res, 200, { name })
        : send(res, 404, { message: 'Branch not found' });
    }
    if (req.method === 'GET' && route.startsWith('/git/ref/heads/')) {
      return send(res, 200, { object: { sha: 'a'.repeat(40) } });
    }
    if (req.method === 'POST' && route === '/git/refs') {
      state.branches.add(body.ref.replace('refs/heads/', ''));
      return send(res, 201, { ref: body.ref });
    }

    // --- contents ---
    if (route.startsWith('/contents/')) {
      const filePath = route.slice('/contents/'.length);
      if (req.method === 'GET') {
        const file = state.files.get(filePath);
        if (!file) return send(res, 404, { message: 'Not Found' });
        return send(res, 200, {
          content: file.toString('base64').replace(/(.{60})/g, '$1\n'),
          encoding: 'base64',
          sha: sha(file),
        });
      }
      if (req.method === 'PUT') {
        const current = state.files.get(filePath);
        const expected = current ? sha(current) : undefined;
        if (state.forceConflict || (expected && body.sha !== expected)) {
          state.forceConflict = false;
          return send(res, 409, { message: 'is at ' + expected + ' but expected ' + body.sha });
        }
        const next = Buffer.from(body.content, 'base64');
        state.files.set(filePath, next);
        const commitSha = sha(Buffer.concat([next, Buffer.from(body.message)]));
        state.commits.push({
          sha: commitSha,
          path: filePath,
          commit: {
            message: body.message,
            author: { name: body.author?.name, email: body.author?.email, date: new Date().toISOString() },
          },
        });
        return send(res, 200, { commit: { sha: commitSha }, content: { sha: sha(next) } });
      }
    }

    // --- compare / merge ---
    if (req.method === 'GET' && route.startsWith('/compare/')) {
      const head = route.split('...')[1];
      if (!state.branches.has(head)) return send(res, 404, { message: 'Not Found' });
      return send(res, 200, {
        ahead_by: state.commits.length,
        files: [...new Set(state.commits.map((c) => c.path))].map((p) => ({ filename: p, status: 'modified' })),
        commits: state.commits.map(({ sha, commit }) => ({ sha, commit })),
      });
    }
    if (req.method === 'POST' && route === '/merges') {
      if (state.commits.length === 0) return send(res, 204);
      state.merges.push({ count: state.commits.length, message: body.commit_message });
      state.commits = [];
      return send(res, 201, { sha: 'm'.repeat(40) });
    }

    return send(res, 404, { message: `unhandled ${req.method} ${route}` });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () =>
      resolve({
        state,
        csvPath: CSV_PATH,
        overridesPath: OVERRIDES_PATH,
        csv: () => state.files.get(CSV_PATH).toString('utf8'),
        overrides: () => JSON.parse(state.files.get(OVERRIDES_PATH).toString('utf8')),
        close: () => new Promise((r) => server.close(r)),
      })
    );
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] || 8791);
  await startMockGitHub(port);
  console.log(`mock GitHub listening on http://127.0.0.1:${port}`);
}
