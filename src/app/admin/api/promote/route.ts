import { requireAdmin, json, errorResponse } from '@/lib/admin-api';
import { getStagingStatus, promoteStaging } from '@/lib/github-catalog';

export const runtime = 'edge';

// GET  — what is waiting on the staging branch (drives the admin's pending banner).
// POST — merge staging into the live branch, which triggers .github/workflows/deploy.yml.

export async function GET(request: Request) {
  const gate = await requireAdmin(request);
  if (gate instanceof Response) return gate;

  try {
    const status = await getStagingStatus(gate.config);
    return json({ ok: true, ...status, stagingBranch: gate.config.stagingBranch });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const gate = await requireAdmin(request);
  if (gate instanceof Response) return gate;
  const { config, email } = gate;

  try {
    const result = await promoteStaging(
      config,
      `admin: promote ${config.stagingBranch} to ${config.baseBranch}${email ? ` (${email})` : ''}`
    );
    if (!result.merged) {
      return json({
        ok: true,
        merged: false,
        message: 'Nothing to promote — staging matches live.',
      });
    }
    return json({
      ok: true,
      merged: true,
      sha: result.sha,
      // The deploy workflow picks it up from here; there is no deploy call to make.
      message:
        'Promoted. The site rebuilds automatically and is usually live within a few minutes.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
