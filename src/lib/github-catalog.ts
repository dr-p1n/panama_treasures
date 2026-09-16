// GitHub Contents API client for the hosted admin.
//
// Why GitHub and not a database: the live site renders from src/data/watches.ts,
// which scripts/import-catalog-csv.py generates from the catalog CSV plus the
// status-overrides JSON. The edge runtime cannot run that Python importer, so
// the admin writes only the two *source* files to a staging branch and lets
// .github/workflows/regenerate-catalog.yml regenerate watches.ts there.
// Promoting merges catalog-staging into main, which triggers the normal deploy.
//
// Every write is conditional on the file SHA the caller read, so two admins
// editing at once produce a 409 instead of one silently overwriting the other.
import { readEnv } from './runtime-env';
import { parseCsv, serializeCsv } from './csv';
import catalogSource from '../../scripts/_catalog-source.json';

export { parseCsv, serializeCsv };

// Repo-relative paths of the two files the admin is allowed to write, and the
// branch it writes them to.
//
// The CSV path comes from scripts/_catalog-source.json — the same file the
// Python importer and the local edit tool read — so the monthly catalog can be
// swapped in one place. Pointing any of the three at a stale CSV makes the
// importer drop every listing whose photo slug that CSV can no longer produce.
export const CATALOG_CSV_PATH: string = catalogSource.csv;
export const STATUS_OVERRIDES_PATH = 'scripts/_status-overrides.json';
const DEFAULT_REPO = 'dr-p1n/panama_treasures';
const DEFAULT_STAGING_BRANCH = 'catalog-staging';
const DEFAULT_BASE_BRANCH = 'main';

// Overridable so the endpoints can be exercised against a mock GitHub
// (scripts/test-admin-api.mjs) and so a white-label deploy can point at a
// GitHub Enterprise host. Read per request — getRequestContext() only exists
// inside one.
function apiBase(): string {
  return readEnv('GITHUB_API_BASE') || 'https://api.github.com';
}

export class GitHubError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, message: string, detail = '') {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.detail = detail;
  }
}

export interface CatalogRepoConfig {
  owner: string;
  repo: string;
  token: string;
  stagingBranch: string;
  baseBranch: string;
}

export function getCatalogRepoConfig(): CatalogRepoConfig | null {
  const token = readEnv('GITHUB_TOKEN');
  if (!token) return null;
  const [owner, repo] = (readEnv('GITHUB_REPO') || DEFAULT_REPO).split('/');
  if (!owner || !repo) return null;
  return {
    owner,
    repo,
    token,
    stagingBranch: readEnv('CATALOG_STAGING_BRANCH') || DEFAULT_STAGING_BRANCH,
    baseBranch: readEnv('CATALOG_BASE_BRANCH') || DEFAULT_BASE_BRANCH,
  };
}

// Path segments carry spaces and parentheses ("catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29"),
// so each one has to be encoded while the separators stay literal.
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

async function ghFetch(
  config: CatalogRepoConfig,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  return fetch(`${apiBase()}/repos/${config.owner}/${config.repo}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${config.token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      // GitHub rejects API requests without a User-Agent.
      'user-agent': 'panama-treasures-admin',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });
}

async function failure(response: Response, what: string): Promise<GitHubError> {
  const detail = await response.text().catch(() => '');
  return new GitHubError(
    response.status,
    `${what} failed (HTTP ${response.status})`,
    detail.slice(0, 500)
  );
}

// --- base64 (the Contents API speaks base64 in both directions) ---------------

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  // btoa takes a binary string; chunk it so large photos don't blow the stack.
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function decodeBase64(b64: string): Uint8Array {
  // GitHub wraps its base64 payloads at 60 chars.
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// --- reads -------------------------------------------------------------------

export interface RepoFile {
  content: string;
  sha: string;
}

/** Returns null when the file does not exist on that ref. */
export async function getFile(
  config: CatalogRepoConfig,
  path: string,
  ref: string
): Promise<RepoFile | null> {
  const response = await ghFetch(
    config,
    `/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`
  );
  if (response.status === 404) return null;
  if (!response.ok) throw await failure(response, `reading ${path}`);

  const body = (await response.json()) as { content?: string; encoding?: string; sha?: string };
  if (body.encoding !== 'base64' || typeof body.content !== 'string' || !body.sha) {
    throw new GitHubError(
      502,
      `reading ${path} returned an unexpected payload`,
      body.encoding ?? ''
    );
  }
  return { content: new TextDecoder().decode(decodeBase64(body.content)), sha: body.sha };
}

// --- writes ------------------------------------------------------------------

export interface PutFileOptions {
  path: string;
  content: string | Uint8Array;
  sha?: string;
  branch: string;
  message: string;
  /** Access-verified email, recorded as the commit author for the Phase 4 audit log. */
  authorEmail?: string;
}

export async function putFile(
  config: CatalogRepoConfig,
  options: PutFileOptions
): Promise<{ commitSha: string; contentSha: string }> {
  const bytes =
    typeof options.content === 'string'
      ? new TextEncoder().encode(options.content)
      : options.content;

  const payload: Record<string, unknown> = {
    message: options.message,
    content: encodeBase64(bytes),
    branch: options.branch,
  };
  if (options.sha) payload.sha = options.sha;
  if (options.authorEmail) {
    payload.author = { name: options.authorEmail.split('@')[0], email: options.authorEmail };
  }

  const response = await ghFetch(config, `/contents/${encodePath(options.path)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

  // 409 is GitHub's stale-SHA response; 422 covers the "sha wasn't supplied but
  // the file exists" variant. Both mean someone else edited first — surface it
  // rather than retrying, so the UI can tell the user to reload.
  if (response.status === 409 || response.status === 422) {
    throw new GitHubError(
      409,
      'This file changed on the staging branch since you loaded it. Reload the admin and redo the edit.',
      (await response.text().catch(() => '')).slice(0, 500)
    );
  }
  if (!response.ok) throw await failure(response, `writing ${options.path}`);

  const body = (await response.json()) as { commit?: { sha?: string }; content?: { sha?: string } };
  return { commitSha: body.commit?.sha ?? '', contentSha: body.content?.sha ?? '' };
}

/** Creates the staging branch off the base branch the first time an edit is made. */
export async function ensureStagingBranch(config: CatalogRepoConfig): Promise<void> {
  const existing = await ghFetch(config, `/branches/${encodeURIComponent(config.stagingBranch)}`);
  if (existing.ok) return;
  if (existing.status !== 404)
    throw await failure(existing, `checking branch ${config.stagingBranch}`);

  const base = await ghFetch(config, `/git/ref/heads/${encodeURIComponent(config.baseBranch)}`);
  if (!base.ok) throw await failure(base, `reading branch ${config.baseBranch}`);
  const baseBody = (await base.json()) as { object?: { sha?: string } };
  const sha = baseBody.object?.sha;
  if (!sha) throw new GitHubError(502, `branch ${config.baseBranch} has no commit SHA`);

  const created = await ghFetch(config, '/git/refs', {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${config.stagingBranch}`, sha }),
  });
  // 422 here means it was created concurrently — that is the state we wanted.
  if (!created.ok && created.status !== 422) {
    throw await failure(created, `creating branch ${config.stagingBranch}`);
  }
}

// --- staging status + promote ------------------------------------------------

export interface StagingStatus {
  branchExists: boolean;
  aheadBy: number;
  files: { path: string; status: string }[];
  commits: { sha: string; message: string; author: string; date: string }[];
}

export async function getStagingStatus(config: CatalogRepoConfig): Promise<StagingStatus> {
  const response = await ghFetch(
    config,
    `/compare/${encodeURIComponent(config.baseBranch)}...${encodeURIComponent(config.stagingBranch)}`
  );
  if (response.status === 404) {
    return { branchExists: false, aheadBy: 0, files: [], commits: [] };
  }
  if (!response.ok) throw await failure(response, 'comparing branches');

  const body = (await response.json()) as {
    ahead_by?: number;
    files?: { filename: string; status: string }[];
    commits?: {
      sha: string;
      commit?: { message?: string; author?: { name?: string; email?: string; date?: string } };
    }[];
  };

  return {
    branchExists: true,
    aheadBy: body.ahead_by ?? 0,
    files: (body.files ?? []).map((f) => ({ path: f.filename, status: f.status })),
    commits: (body.commits ?? [])
      .map((c) => ({
        sha: c.sha,
        message: c.commit?.message ?? '',
        author: c.commit?.author?.email || c.commit?.author?.name || '',
        date: c.commit?.author?.date ?? '',
      }))
      .reverse(),
  };
}

export type PromoteResult =
  { merged: true; sha: string } | { merged: false; reason: 'nothing-to-merge' };

export async function promoteStaging(
  config: CatalogRepoConfig,
  commitMessage: string
): Promise<PromoteResult> {
  const response = await ghFetch(config, '/merges', {
    method: 'POST',
    body: JSON.stringify({
      base: config.baseBranch,
      head: config.stagingBranch,
      commit_message: commitMessage,
    }),
  });

  if (response.status === 204) return { merged: false, reason: 'nothing-to-merge' };
  if (response.status === 409) {
    throw new GitHubError(
      409,
      `${config.stagingBranch} conflicts with ${config.baseBranch} and cannot be merged automatically. It needs a manual merge in GitHub.`,
      (await response.text().catch(() => '')).slice(0, 500)
    );
  }
  if (!response.ok) throw await failure(response, 'promoting staging to live');

  const body = (await response.json()) as { sha?: string };
  return { merged: true, sha: body.sha ?? '' };
}
