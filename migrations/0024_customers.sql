-- Panama Treasures 3.0, Sprint 1: cuenta de cliente (Ley 81: consentimiento con fecha y versión del texto; ARCO = anonimizar la fila, no borrarla).
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.

CREATE TABLE IF NOT EXISTS customers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  email            TEXT NOT NULL UNIQUE,              -- minúsculas, ya verificado con PIN: la fila solo existe después de verificar
  name             TEXT NOT NULL DEFAULT '',
  whatsapp         TEXT NOT NULL DEFAULT '',          -- solo dígitos con código de país (igual que vip_clients)
  consent_on       INTEGER NOT NULL,                  -- unix ms en que aceptó la política de privacidad
  consent_version  TEXT NOT NULL,                     -- qué texto aceptó (versión fija en código)
  vip_client_id    INTEGER,                           -- opcional: el mismo cliente en la lista VIP (sin FK; ver pregunta 6)
  created_at       INTEGER NOT NULL,
  last_login_at    INTEGER,
  anonymized_at    INTEGER                            -- ARCO: email/name/whatsapp se vacían, la fila y su libro quedan
);

-- Inicio de sesión sin contraseña: correo + PIN de 6 dígitos que llega por correo (Resend). Solo se guarda el hash del PIN.
-- Vence en minutos, se usa una vez y se bloquea tras unos intentos fallidos (`attempts`). El código limita cuántos PIN se piden por correo.
-- El mismo PIN verifica al comprador al comprar y a quien recibe un regalo al reclamarlo.
CREATE TABLE IF NOT EXISTS login_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL,                          -- aún puede no existir el cliente (registro nuevo)
  code_hash   TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON login_codes(email, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash   TEXT NOT NULL UNIQUE,                  -- la cookie lleva el token; aquí solo el hash
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_customer ON sessions(customer_id);

