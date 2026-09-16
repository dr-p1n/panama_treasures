# DATRUM white-label assets

Portable across clients. Neither file depends on this repo — copy the folder
into any project, or keep it here and treat this repo as the reference build.

- **`client-admin-template.md`** — the project file. Architecture that stays
  fixed, the list of things you change per prospect, build order, quoting and a
  pre-flight checklist.
- **`admin-demo.html`** — standalone clickable demo. No build, no backend, no
  network. Edit the `CONFIG` block at the top to re-skin it for a prospect.

Reference implementation of everything described here: `/admin` in this repo
(`src/app/admin/`, `src/lib/github-catalog.ts`, `src/middleware.ts`).
