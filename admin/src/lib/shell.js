// The one HTML page of the admin. No inline script, no inline style, no user data in it: the page
// asks /admin/api/me who is signed in and draws the rest with textContent.
export const SHELL_HTML = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Panel · Panama Treasures</title>
<link rel="icon" href="/admin/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/admin/admin.css">
</head>
<body>
<div id="app" class="app" aria-live="polite"><p class="muted">Cargando…</p></div>
<noscript><p class="notice">Este panel necesita JavaScript.</p></noscript>
<script type="module" src="/admin/admin.js"></script>
</body>
</html>
`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** A refusal page for a person who opened the admin in a browser. `code` is the English diagnostic. */
export function denyPage(message, code) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Panel · Panama Treasures</title>
</head>
<body>
<main >
<h1>Panama Treasures</h1>
<p>${esc(message)}</p>
<p class="muted"><code>${esc(code)}</code></p>
</main>
</body>
</html>
`;
}
