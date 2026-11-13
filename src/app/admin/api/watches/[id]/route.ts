import { watches } from '@/data/watches';
import { requireAdmin, json, errorResponse, badRequest, BadRequest } from '@/lib/admin-api';
import {
  CATALOG_CSV_PATH,
  STATUS_OVERRIDES_PATH,
  ensureStagingBranch,
  getFile,
  parseCsv,
  putFile,
  serializeCsv,
  type CatalogRepoConfig,
} from '@/lib/github-catalog';

export const runtime = 'edge';

// Writes one catalog field to the staging branch. Mirrors scripts/edit-catalog-row.py
// exactly — price/box/papers are a single cell of the catalog CSV, status is a key
// in scripts/_status-overrides.json — except that it commits over the GitHub API
// instead of the filesystem, and the importer is rerun by
// .github/workflows/regenerate-catalog.yml instead of a subprocess.

const CSV_COLUMN = {
  price: 'Precio',
  hasBox: 'Caja',
  hasPapers: 'Papeles',
} as const;

type CsvField = keyof typeof CSV_COLUMN;
type EditableField = CsvField | 'status';

const STATUS_VALUES = ['Available', 'Reserved', 'Sold'] as const;
type Status = (typeof STATUS_VALUES)[number];

// scripts/import-catalog-csv.py drops any row priced outside this band, which
// would delete the listing from the site rather than reprice it. Reject instead.
const MIN_PRICE = 50;
const MAX_PRICE = 50000;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin(request);
  if (gate instanceof Response) return gate;
  const { config, email } = gate;

  const { id } = await params;
  const watch = watches.find((w) => w.id === id);
  if (!watch) return json({ error: 'not-found', message: `No watch with id ${id}` }, 404);

  let body: { field?: string; value?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: 'bad-request', message: 'Body must be JSON.' }, 400);
  }

  const field = body.field as EditableField | undefined;
  if (!field || (field !== 'status' && !(field in CSV_COLUMN))) {
    return json(
      {
        error: 'bad-request',
        message: `field must be one of price, hasBox, hasPapers, status (got ${String(body.field)})`,
      },
      400
    );
  }

  try {
    await ensureStagingBranch(config);
    const result =
      field === 'status'
        ? await editStatus(config, watch.slug, body.value, email)
        : await editCsvCell(config, watch, field, body.value, email);
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

// --- CSV cell edits (price / box / papers) -----------------------------------

async function editCsvCell(
  config: CatalogRepoConfig,
  watch: (typeof watches)[number],
  field: CsvField,
  rawValue: unknown,
  email?: string
) {
  // Validate before reading the file so a bad value costs no API call.
  const amount = field === 'price' ? parsePriceInput(rawValue) : 0;
  const siNo = field === 'price' ? '' : formatSiNo(field, rawValue);

  const file = await getFile(config, CATALOG_CSV_PATH, config.stagingBranch);
  if (!file) {
    return badRequest(`Catalog CSV not found on ${config.stagingBranch}: ${CATALOG_CSV_PATH}`);
  }

  const rows = parseCsv(file.content);
  if (rows.length === 0) return badRequest('Catalog CSV is empty.');

  const header = rows[0];
  const colIdx = header.indexOf(CSV_COLUMN[field]);
  const marcaIdx = header.indexOf('Marca');
  const refIdx = header.indexOf('Referencia');
  if (colIdx === -1)
    return badRequest(`Column ${CSV_COLUMN[field]} not found in the catalog CSV header.`);
  if (marcaIdx === -1 || refIdx === -1)
    return badRequest('Catalog CSV is missing the Marca or Referencia column.');

  // Match by (Marca, Referencia) — case-insensitive on Marca because the CSV is uppercase.
  const matches: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.length <= Math.max(marcaIdx, refIdx)) continue;
    if (
      row[marcaIdx].trim().toLowerCase() === watch.brand.toLowerCase() &&
      row[refIdx].trim() === watch.reference
    ) {
      matches.push(i);
    }
  }
  if (matches.length === 0) {
    return badRequest(`No CSV row matches brand "${watch.brand}" reference "${watch.reference}".`);
  }
  if (matches.length > 1) {
    return badRequest(
      `${matches.length} CSV rows match brand "${watch.brand}" reference "${watch.reference}" — resolve the duplicate in the CSV before editing.`
    );
  }

  const rowIdx = matches[0];
  const oldCell = rows[rowIdx][colIdx];
  const newCell =
    field === 'price'
      ? formatPriceCell(
          amount,
          oldCell,
          rows.slice(1).map((r) => r[colIdx] ?? '')
        )
      : siNo;
  if (oldCell === newCell) {
    return {
      ok: true as const,
      changed: false,
      field,
      value: newCell.trim(),
      message: 'Ya tiene ese valor.',
    };
  }
  rows[rowIdx][colIdx] = newCell;

  const commit = await putFile(config, {
    path: CATALOG_CSV_PATH,
    content: serializeCsv(rows),
    sha: file.sha,
    branch: config.stagingBranch,
    message: `admin: ${watch.brand} ${watch.reference} ${field} ${oldCell.trim()} -> ${newCell.trim()}${email ? ` (${email})` : ''}`,
    authorEmail: email,
  });

  return {
    ok: true as const,
    changed: true,
    field,
    value: newCell.trim(),
    commitSha: commit.commitSha,
  };
}

function parsePriceInput(rawValue: unknown): number {
  const raw = String(rawValue ?? '').replace(/[$,\s]/g, '');
  const amount = Number(raw);
  if (!raw || !Number.isFinite(amount))
    throw new BadRequest(`El precio debe ser numérico (recibido: "${String(rawValue)}").`);
  if (amount < MIN_PRICE || amount > MAX_PRICE) {
    throw new BadRequest(
      `El precio debe estar entre $${MIN_PRICE} y $${MAX_PRICE.toLocaleString('en-US')}. El importador del catálogo descarta las filas fuera de ese rango, así que la pieza desaparecería del sitio en lugar de cambiar de precio.`
    );
  }
  return amount;
}

/**
 * Writes the price back in the style the CSV already uses, rather than one
 * fixed house format: the April catalog wrote `" $1,700.00 "` and the June one
 * writes `$1700`. The importer strips punctuation either way, so this is about
 * not leaving the file inconsistent for the next person who opens it.
 *
 * Padding, currency symbol and decimals come from the cell being replaced;
 * thousands separators come from the whole column, since a cell under $1,000
 * cannot show whether the file groups digits.
 */
function formatPriceCell(amount: number, existingCell: string, column: string[]): string {
  const body = existingCell.trim();
  const reference = body || column.map((c) => c.trim()).find(Boolean) || '$0';
  const referenceCell = body ? existingCell : column.find((c) => c.trim()) || '';

  const leading = /^\s*/.exec(referenceCell)?.[0] ?? '';
  const trailing = /\s*$/.exec(referenceCell)?.[0] ?? '';
  const dollar = reference.includes('$') ? '$' : '';
  const grouped = column.some((c) => c.includes(','));
  // Keep cents when the file shows cents, or when the new price actually has them.
  const decimals = /\.\d/.test(reference) || !Number.isInteger(amount);

  const fixed = decimals ? amount.toFixed(2) : String(Math.round(amount));
  const [whole, cents] = fixed.split('.');
  const wholeOut = grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole;

  return `${leading}${dollar}${wholeOut}${cents ? `.${cents}` : ''}${trailing}`;
}

function formatSiNo(field: CsvField, rawValue: unknown): string {
  if (rawValue === true || rawValue === 'SI') return 'SI';
  if (rawValue === false || rawValue === 'NO') return 'NO';
  throw new BadRequest(`${field} must be true/false or "SI"/"NO", got "${String(rawValue)}".`);
}

// --- status edits ------------------------------------------------------------

// Spanish labels for the "already …" message; the stored values stay English.
const STATUS_ES: Record<string, string> = { Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' };

async function editStatus(
  config: CatalogRepoConfig,
  slug: string,
  rawValue: unknown,
  email?: string
) {
  const value = String(rawValue ?? '') as Status;
  if (!STATUS_VALUES.includes(value)) {
    return badRequest(
      `status must be one of ${STATUS_VALUES.join(', ')} (got "${String(rawValue)}").`
    );
  }

  const file = await getFile(config, STATUS_OVERRIDES_PATH, config.stagingBranch);
  if (!file)
    return badRequest(
      `Status overrides file not found on ${config.stagingBranch}: ${STATUS_OVERRIDES_PATH}`
    );

  let data: { overrides?: Record<string, string> } & Record<string, unknown>;
  try {
    data = JSON.parse(file.content);
  } catch {
    return badRequest(`${STATUS_OVERRIDES_PATH} is not valid JSON.`);
  }
  const overrides = (data.overrides ??= {});
  const previous = overrides[slug];

  // 'Available' is the importer's default — represented by the absence of a key.
  if (value === 'Available') {
    if (!(slug in overrides)) {
      return {
        ok: true as const,
        changed: false,
        field: 'status' as const,
        value,
        message: 'Ya está Disponible.',
      };
    }
    delete overrides[slug];
  } else {
    if (previous === value) {
      return {
        ok: true as const,
        changed: false,
        field: 'status' as const,
        value,
        message: `Ya está ${STATUS_ES[value] ?? value}.`,
      };
    }
    overrides[slug] = value;
  }

  const commit = await putFile(config, {
    path: STATUS_OVERRIDES_PATH,
    // Byte-for-byte the format scripts/edit-catalog-row.py writes.
    content: JSON.stringify(data, null, 2) + '\n',
    sha: file.sha,
    branch: config.stagingBranch,
    message: `admin: ${slug} status ${previous ?? 'Available'} -> ${value}${email ? ` (${email})` : ''}`,
    authorEmail: email,
  });

  return {
    ok: true as const,
    changed: true,
    field: 'status' as const,
    value,
    commitSha: commit.commitSha,
  };
}
