-- ── Coleccionables: quién graduó la pieza admite más casas (PMG para billetes) ──────────────────────────────────────────────────────
-- La lista de `grader` pasa a validarla solo el Worker, como grado y pureza (así la próxima casa no necesita migración).
-- SQLite no puede quitar un CHECK: se reconstruye `collectible_specs`. Es seguro: ninguna tabla la referencia (0035), así que el DROP
-- no borra nada más; las filas se copian y sus índices se vuelven a crear. `items` no se toca.
CREATE TABLE collectible_specs_new (
  item_id         TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CHECK (category IN ('coin', 'banknote', 'medal')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',
  issuer_country  TEXT NOT NULL DEFAULT '',
  denomination    TEXT NOT NULL DEFAULT '',
  year_num        INTEGER CHECK (year_num IS NULL OR year_num BETWEEN -3000 AND 2200),
  year_text       TEXT NOT NULL DEFAULT '',
  mint_mark       TEXT NOT NULL DEFAULT '',
  catalog_ref     TEXT NOT NULL DEFAULT '',
  material        TEXT NOT NULL DEFAULT '',
  fineness        INTEGER CHECK (fineness IS NULL OR fineness BETWEEN 1 AND 1000),
  weight_g        REAL NOT NULL DEFAULT 0,
  diameter_mm     REAL NOT NULL DEFAULT 0,
  grader          TEXT NOT NULL DEFAULT 'none',    -- 'none', 'PCGS', 'NGC', 'PMG', 'other'. Lista fija (la valida el Worker)
  grade           TEXT NOT NULL DEFAULT '',        -- 'MS 63', 'MS 65 RD', '66' (billete). Lista fija (la valida el Worker)
  cert_number     TEXT NOT NULL DEFAULT '',
  internal_code   TEXT,
  details         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details))
);
INSERT INTO collectible_specs_new (item_id, category, title_es, title_en, issuer_country, denomination, year_num, year_text, mint_mark, catalog_ref, material, fineness, weight_g, diameter_mm, grader, grade, cert_number, internal_code, details)
SELECT item_id, category, title_es, title_en, issuer_country, denomination, year_num, year_text, mint_mark, catalog_ref, material, fineness, weight_g, diameter_mm, grader, grade, cert_number, internal_code, details FROM collectible_specs;
DROP TABLE collectible_specs;
ALTER TABLE collectible_specs_new RENAME TO collectible_specs;
CREATE INDEX IF NOT EXISTS idx_collectible_category ON collectible_specs(category);
CREATE UNIQUE INDEX IF NOT EXISTS idx_collectible_cert ON collectible_specs(grader, cert_number) WHERE grader <> 'none' AND cert_number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_collectible_internal_code ON collectible_specs(internal_code) WHERE internal_code IS NOT NULL;
