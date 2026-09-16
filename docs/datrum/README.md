# DATRUM white-label assets

Portable across clients. Neither file depends on this repo — copy the folder
into any project, or keep it here and treat this repo as the reference build.

- **`client-admin-template.md`** — the project file. Architecture that stays
  fixed, the list of things you change per prospect, build order, quoting and a
  pre-flight checklist.
- **`admin-demo.html`** — standalone clickable demo. No build, no backend, no
  network. Edit the `CONFIG` block at the top to re-skin it for a prospect.
- **`portal-template.md`** — file index for `src/app/portal/` (the richer,
  in-app demo): which file holds what, which lines change per prospect, and the
  rules that survive the swap.
- **`datrum-admin-kit.md`** — both of the above in one file, with the demo HTML
  fenced in an appendix. Generated; for uploading somewhere that takes a single
  document (a Claude project's knowledge, a client handover). Regenerate it
  rather than editing it, so it cannot drift from the two source files.

Reference implementation of everything described here: `/admin` in this repo
(`src/app/admin/`, `src/lib/github-catalog.ts`, `src/middleware.ts`).

## Live demo vs. the standalone file

`admin-demo.html` stays the portable artefact — one file, no build, re-skinnable
from its `CONFIG` block, right for a cold prospect.

For Panama Treasures itself there is now a richer one at **`/portal`**
(`src/app/portal/`): the real admin component driven by an in-memory store,
against the real 77-piece catalog, with the deploy pipeline, the reporting
tables, the photo pipeline and the audit log as separate tabs. It shares the
client's session state across all four, so an edit made in one shows up in the
others. Bilingual, and unlisted rather than Access-gated — see
`docs/hosted-admin-setup.md` for why that is safe here.

Porting it to another client is the same job as re-skinning the HTML file, with
one extra step: the demo store mirrors the edit rules of the real API route, so
those have to be kept in step.
