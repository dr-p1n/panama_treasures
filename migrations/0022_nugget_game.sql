-- Panama Treasures 3.0, Sprint 1: La carrera de Nugget (videojuego).
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.

-- Un tema por temporada = una fila con su configuración (fondo, obstáculos, partículas, sombrero). Nuevo skin = nueva fila, sin código nuevo.
CREATE TABLE IF NOT EXISTS game_themes (
  id           TEXT PRIMARY KEY,                       -- 'navidad' | 'mina-de-oro' | ...
  name         TEXT NOT NULL,
  config_json  TEXT NOT NULL,
  active       INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  updated_by   TEXT NOT NULL,
  updated_at   INTEGER NOT NULL
);

-- Una partida: el servidor la abre (hora y semilla firmadas) y la cierra con el puntaje; la duración la mide el servidor, no el navegador.
CREATE TABLE IF NOT EXISTS game_runs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  theme_id      TEXT NOT NULL,
  started_at    INTEGER NOT NULL,
  finished_at   INTEGER,
  coins_silver  INTEGER NOT NULL DEFAULT 0,
  coins_gold    INTEGER NOT NULL DEFAULT 0,
  coins_diamond INTEGER NOT NULL DEFAULT 0,
  score         INTEGER NOT NULL DEFAULT 0,            -- 1*plata + 3*oro + 10*diamante (lo recalcula el servidor)
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  points_awarded INTEGER NOT NULL DEFAULT 0,           -- tras tasa y tope diario
  week_start    TEXT NOT NULL                          -- lunes de esa semana, fecha de Panamá 'YYYY-MM-DD'
);
CREATE INDEX IF NOT EXISTS idx_game_runs_week ON game_runs(week_start, score DESC);
CREATE INDEX IF NOT EXISTS idx_game_runs_customer ON game_runs(customer_id, started_at);

CREATE TABLE IF NOT EXISTS game_weekly_awards (
  week_start   TEXT PRIMARY KEY,
  customer_id  INTEGER REFERENCES customers(id),
  prize        TEXT NOT NULL DEFAULT '',               -- [PREMIO SEMANAL]
  awarded_by   TEXT,
  awarded_at   INTEGER
);

