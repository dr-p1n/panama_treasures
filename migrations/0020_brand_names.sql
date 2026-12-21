-- How the site writes each watch brand, editable from the admin (Relojes > Nombres de marcas).
-- The publish job exports this table to scripts/_brand-names.json and the importer (scripts/import-catalog-csv.py) reads it:
-- a piece's brand, typed any way ("jaeger lecoultre", "TAG HEUER"), is looked up by its UPPER CASE key and shown with `display`.
-- A brand that is not listed still imports: its name in title case ("Breguet"), as before. Listing it only fixes how it is spelled.
-- The rows below are the importer's built-in map (BRAND_DISPLAY); a test fails if the two drift.
-- Additive: one new table, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS brand_names (
  key         TEXT PRIMARY KEY,   -- the brand as the importer reads it: spaces collapsed, UPPER CASE ('TAG HEUER')
  display     TEXT NOT NULL,      -- how the public site writes it ('TAG Heuer')
  updated_at  INTEGER NOT NULL,   -- unix ms
  updated_by  TEXT NOT NULL       -- 'seed' for the built-in rows
);

-- (Cloudflare D1 allows only a few terms in one compound SELECT, so the rows go in three inserts of ten.)
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by)
SELECT key, display, 0, 'seed' FROM (
  SELECT 'BAUME & MERCIER' AS key, 'Baume & Mercier' AS display UNION ALL
  SELECT 'BLANCPAIN' AS key, 'Blancpain' AS display UNION ALL
  SELECT 'BULOVA' AS key, 'Bulova' AS display UNION ALL
  SELECT 'BVLGARI' AS key, 'Bvlgari' AS display UNION ALL
  SELECT 'CARTIER' AS key, 'Cartier' AS display UNION ALL
  SELECT 'CHARRIOL' AS key, 'Charriol' AS display UNION ALL
  SELECT 'CHOPARD' AS key, 'Chopard' AS display UNION ALL
  SELECT 'CITIZEN' AS key, 'Citizen' AS display UNION ALL
  SELECT 'CONCORD' AS key, 'Concord' AS display UNION ALL
  SELECT 'CORUM' AS key, 'Corum' AS display
);
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by)
SELECT key, display, 0, 'seed' FROM (
  SELECT 'EBEL' AS key, 'Ebel' AS display UNION ALL
  SELECT 'EDOX' AS key, 'Edox' AS display UNION ALL
  SELECT 'FREDERIQUE CONSTANT' AS key, 'Frederique Constant' AS display UNION ALL
  SELECT 'GIRARD PERREGAUX' AS key, 'Girard Perregaux' AS display UNION ALL
  SELECT 'HAMILTON' AS key, 'Hamilton' AS display UNION ALL
  SELECT 'HUBLOT' AS key, 'Hublot' AS display UNION ALL
  SELECT 'IWC' AS key, 'IWC' AS display UNION ALL
  SELECT 'LONGINES' AS key, 'Longines' AS display UNION ALL
  SELECT 'MIDO' AS key, 'Mido' AS display UNION ALL
  SELECT 'MONTBLANC' AS key, 'Montblanc' AS display
);
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by)
SELECT key, display, 0, 'seed' FROM (
  SELECT 'MOVADO' AS key, 'Movado' AS display UNION ALL
  SELECT 'OMEGA' AS key, 'Omega' AS display UNION ALL
  SELECT 'ORIS' AS key, 'Oris' AS display UNION ALL
  SELECT 'RAYMOND WEIL' AS key, 'Raymond Weil' AS display UNION ALL
  SELECT 'ROLEX' AS key, 'Rolex' AS display UNION ALL
  SELECT 'SEIKO' AS key, 'Seiko' AS display UNION ALL
  SELECT 'TAG HEUER' AS key, 'TAG Heuer' AS display UNION ALL
  SELECT 'TISSOT' AS key, 'Tissot' AS display UNION ALL
  SELECT 'TUDOR' AS key, 'Tudor' AS display UNION ALL
  SELECT 'VICTORINOX' AS key, 'Victorinox' AS display
);
