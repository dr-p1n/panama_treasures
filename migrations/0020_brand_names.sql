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

-- (Cloudflare D1 allows only 5 terms in a compound SELECT, so each brand is its own insert: no UNION ALL.)
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('BAUME & MERCIER', 'Baume & Mercier', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('BLANCPAIN', 'Blancpain', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('BULOVA', 'Bulova', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('BVLGARI', 'Bvlgari', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CARTIER', 'Cartier', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CHARRIOL', 'Charriol', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CHOPARD', 'Chopard', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CITIZEN', 'Citizen', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CONCORD', 'Concord', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('CORUM', 'Corum', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('EBEL', 'Ebel', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('EDOX', 'Edox', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('FREDERIQUE CONSTANT', 'Frederique Constant', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('GIRARD PERREGAUX', 'Girard Perregaux', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('HAMILTON', 'Hamilton', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('HUBLOT', 'Hublot', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('IWC', 'IWC', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('LONGINES', 'Longines', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('MIDO', 'Mido', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('MONTBLANC', 'Montblanc', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('MOVADO', 'Movado', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('OMEGA', 'Omega', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('ORIS', 'Oris', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('RAYMOND WEIL', 'Raymond Weil', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('ROLEX', 'Rolex', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('SEIKO', 'Seiko', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('TAG HEUER', 'TAG Heuer', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('TISSOT', 'Tissot', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('TUDOR', 'Tudor', 0, 'seed');
INSERT OR IGNORE INTO brand_names (key, display, updated_at, updated_by) VALUES ('VICTORINOX', 'Victorinox', 0, 'seed');
