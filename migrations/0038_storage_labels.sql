-- ── Almacenamiento y etiquetas para los tres inventarios; metal en relojes ──────────────────────────────────────────────────────────
-- Solo agrega columnas y una tabla: nada de lo que hay se reescribe ni se borra.
-- (La 0037 es del «precio del día», en otra rama; las dos son independientes.)

-- Metal de un reloj, texto como en joyas y coleccionables ('Acero', 'Oro 18k'); '' = sin anotar. También en la cola de aprobación.
ALTER TABLE watch_specs ADD COLUMN material TEXT NOT NULL DEFAULT '';
ALTER TABLE catalog_drafts ADD COLUMN material TEXT NOT NULL DEFAULT '';

-- Lugares donde se guarda una pieza. La lista la edita el equipo en el panel; una pieza tiene uno o ninguno.
CREATE TABLE IF NOT EXISTS locations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  created_by  TEXT NOT NULL
);
INSERT INTO locations (name, created_at, created_by)
SELECT column1, 0, 'seed' FROM (VALUES ('Vitrina'), ('Bóveda'), ('Apartada')) WHERE NOT EXISTS (SELECT 1 FROM locations);

-- La ubicación y el código de la tienda viven en `items`, así que sirven para los tres inventarios. Sin REFERENCES: al borrar una
-- ubicación el Worker deja sus piezas sin ubicación. Los coleccionables siguen guardando su código en collectible_specs.internal_code.
-- Estos dos datos son internos: cambiarlos no toca updated_at ni marca el sitio como «sin publicar».
ALTER TABLE items ADD COLUMN location_id INTEGER;
ALTER TABLE items ADD COLUMN shop_code TEXT;
