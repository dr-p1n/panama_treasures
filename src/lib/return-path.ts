// Where to go after signing in (/cuenta?volver=…). Pure. Only our own screens, spelled exactly: the value comes from the address bar, so anything else
// (another site, another path, extra parameters) is ignored and the person lands in the Bóveda.
const ALLOWED = [/^\/lista\?c=[a-z2-9]{10}$/, /^\/cuenta\/(billetera|puntos|regalar|listas)$/, /^\/cuenta\/regalar\?para=mi$/, /^\/cuenta\/listas\?pieza=[A-Za-z0-9_-]{1,40}$/, /^\/cuenta\/juego(\?g=[A-Za-z0-9_-]{1,40})?$/];

export const safeReturn = (v: unknown): string => (typeof v === 'string' && ALLOWED.some((re) => re.test(v)) ? v : '');

/** The sign-in link that brings the person back to `path` afterwards. */
export const signInHref = (path: string): string => (safeReturn(path) ? `/cuenta?volver=${encodeURIComponent(path)}` : '/cuenta');
