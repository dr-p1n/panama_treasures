#!/usr/bin/env node
// Runs `next dev` against the in-memory mock GitHub (scripts/mock-github.mjs),
// so /admin can be clicked through without a real GITHUB_TOKEN or touching the
// repo. Edits land in the mock's memory and vanish when it stops.
//
// Started by .claude/launch.json ("admin-mock"); also runnable directly.
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockGitHub } from './mock-github.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GH_PORT = Number(process.env.MOCK_GITHUB_PORT || 8791);
const APP_PORT = Number(process.env.PORT || 3123);

await startMockGitHub(GH_PORT);
console.log(`mock GitHub on http://127.0.0.1:${GH_PORT}`);

const child = spawn('npx', ['next', 'dev', '-p', String(APP_PORT)], {
  cwd: REPO,
  env: {
    ...process.env,
    GITHUB_TOKEN: 'mock-token',
    GITHUB_REPO: 'dr-p1n/panama_treasures',
    GITHUB_API_BASE: `http://127.0.0.1:${GH_PORT}`,
  },
  stdio: 'inherit',
});
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
