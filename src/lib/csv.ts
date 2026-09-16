// Minimal CSV reader/writer that round-trips byte-identically with Python's
// `csv` module (excel dialect), which is what generates and consumes
// `catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29` today via
// scripts/import-catalog-csv.py and scripts/edit-catalog-row.py.
//
// It exists because the admin edit endpoint runs on Cloudflare's edge runtime,
// where the Python tooling cannot. Any divergence here would rewrite rows the
// admin never touched, so the round-trip is covered by scripts/test-csv-roundtrip.mjs.

const DELIMITER = ',';
const QUOTE = '"';
// Python's excel dialect writes \r\n; the real catalog file uses it throughout.
const LINE_TERMINATOR = '\r\n';

// Matches csv.reader: \r\n, \n and \r all end a record outside quotes, quotes
// are doubled to escape, and a trailing line terminator yields no extra row.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;

  const endField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === QUOTE) {
        if (text[i + 1] === QUOTE) {
          field += QUOTE;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === QUOTE && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === DELIMITER) {
      endField();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }

  // A file ending in a line terminator has no trailing record; anything else
  // (including a lone final field) does.
  if (field !== '' || fieldStarted || row.length > 0) endRow();

  return rows;
}

// Matches csv.writer with QUOTE_MINIMAL: quote only when the value contains the
// delimiter, a quote, or a line-terminator character.
function serializeField(value: string): string {
  const needsQuotes =
    value.includes(DELIMITER) ||
    value.includes(QUOTE) ||
    value.includes('\r') ||
    value.includes('\n');
  if (!needsQuotes) return value;
  return QUOTE + value.split(QUOTE).join(QUOTE + QUOTE) + QUOTE;
}

export function serializeCsv(rows: string[][]): string {
  return rows.map((row) => row.map(serializeField).join(DELIMITER) + LINE_TERMINATOR).join('');
}
