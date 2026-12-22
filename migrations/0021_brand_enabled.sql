-- Which brands the public site sells, editable from the admin (Relojes > Nombres de marcas): `enabled` = 0 keeps a brand off the site.
-- Until now this was a list in the code (the importer's EXCLUDED_BRANDS): the five rows below start disabled, exactly as that list was.
-- A brand with no row is sold (enabled by default); a disabled one is dropped by the importer, whatever its status or price.
-- Additive: one new column with a default, so the previous admin version keeps working if this is applied first.
ALTER TABLE brand_names ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1));
UPDATE brand_names SET enabled = 0 WHERE key IN ('BULOVA', 'CITIZEN', 'EDOX', 'TISSOT', 'VICTORINOX');
