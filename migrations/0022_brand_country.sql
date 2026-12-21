-- Country of each watch brand, to sort and filter the list in the admin (Relojes > Nombres de marcas).
-- Admin only: the importer and the public site do not read it. NULL = no country chosen yet.
-- Stored as the code the admin's menu uses ('CH', 'US', 'JP'...); the menu itself lives in admin/src/lib/brands.js (COUNTRIES).
-- The values below are a first proposal for the 30 built-in brands; the owner corrects them from the screen.
-- Additive (one nullable column), so the previous admin version keeps working if this is applied first.
-- Plain UPDATEs only: Cloudflare D1 rejects compound SELECTs of more than 5 terms.
ALTER TABLE brand_names ADD COLUMN country TEXT;
UPDATE brand_names SET country = 'CH' WHERE key IN ('BAUME & MERCIER', 'BLANCPAIN', 'CHARRIOL', 'CHOPARD', 'CONCORD', 'CORUM', 'EBEL', 'EDOX', 'FREDERIQUE CONSTANT', 'GIRARD PERREGAUX');
UPDATE brand_names SET country = 'CH' WHERE key IN ('HAMILTON', 'HUBLOT', 'IWC', 'LONGINES', 'MIDO', 'MOVADO', 'OMEGA', 'ORIS', 'RAYMOND WEIL', 'ROLEX');
UPDATE brand_names SET country = 'CH' WHERE key IN ('TAG HEUER', 'TISSOT', 'TUDOR', 'VICTORINOX');
UPDATE brand_names SET country = 'FR' WHERE key = 'CARTIER';
UPDATE brand_names SET country = 'IT' WHERE key = 'BVLGARI';
UPDATE brand_names SET country = 'DE' WHERE key = 'MONTBLANC';
UPDATE brand_names SET country = 'US' WHERE key = 'BULOVA';
UPDATE brand_names SET country = 'JP' WHERE key IN ('CITIZEN', 'SEIKO');
