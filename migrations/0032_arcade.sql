-- Panama Treasures 3.0: el arcade. Cada juego que entrega DATRUM se registra en `arcade_games`; el equipo lo LANZA en una campaña (`arcade_launches`) y lo retira
-- cuando la campaña termina. La tabla de posiciones es por lanzamiento (juego + campaña): se guarda para siempre, pero los clientes la ven solo mientras
-- el lanzamiento está vivo (estado 'live' y la campaña entre sus fechas). El juego ya NO paga puntos de lealtad: `points_awarded` queda en 0 y sin uso.
-- Aditiva: no cambia ninguna fila existente. NO aplicada a ningún D1 (solo con el OK de Julio, primero a staging, junto con 0024 y 0025).

CREATE TABLE IF NOT EXISTS arcade_games (
  id         TEXT PRIMARY KEY,                          -- 'nugget-racing': el id que usa el código del juego
  name       TEXT NOT NULL,
  blurb      TEXT NOT NULL DEFAULT '',                  -- la línea que ve el cliente en la tarjeta del arcade
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO arcade_games (id, name, blurb, created_at) VALUES
  ('nugget-racing', 'Nugget Racing', 'Vuele entre los obstáculos y recoja plata, oro y diamantes para subir en la tabla.', 1796515200000);

CREATE TABLE IF NOT EXISTS arcade_launches (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id      TEXT NOT NULL REFERENCES arcade_games(id),
  campaign_id  TEXT NOT NULL REFERENCES campaigns(id),
  theme_id     TEXT NOT NULL REFERENCES game_themes(id), -- el skin de este lanzamiento
  prize        TEXT NOT NULL DEFAULT '',                  -- premio del #1, opcional: vacío = la tabla no promete nada
  status       TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','removed')),
  launched_by  TEXT NOT NULL,
  launched_at  INTEGER NOT NULL,
  removed_by   TEXT,                                      -- 'system' cuando se retira solo al terminar la campaña
  removed_at   INTEGER
);
-- un juego tiene a lo sumo un lanzamiento vivo a la vez
CREATE UNIQUE INDEX IF NOT EXISTS idx_arcade_one_live ON arcade_launches(game_id) WHERE status = 'live';
CREATE INDEX IF NOT EXISTS idx_arcade_launch_campaign ON arcade_launches(campaign_id);

ALTER TABLE game_runs ADD COLUMN launch_id INTEGER REFERENCES arcade_launches(id);
CREATE INDEX IF NOT EXISTS idx_game_runs_launch ON game_runs(launch_id, score DESC);

-- A quién se le entregó el premio de un lanzamiento (una vez). Reemplaza al premio semanal.
CREATE TABLE IF NOT EXISTS arcade_awards (
  launch_id    INTEGER PRIMARY KEY REFERENCES arcade_launches(id),
  customer_id  INTEGER REFERENCES customers(id),
  prize        TEXT NOT NULL DEFAULT '',
  awarded_by   TEXT,
  awarded_at   INTEGER
);
