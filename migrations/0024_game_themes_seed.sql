-- Panama Treasures 3.0, Sprint 1: los dos skins del brief (Navidad y Mina de oro) como filas de `game_themes`.
-- Aditiva y repetible (INSERT OR IGNORE): no cambia ninguna tabla. Quedan INACTIVOS: el skin activo lo elige el equipo desde el admin.
-- Un skin es DATO (colores, sombrero, lista de obstáculos que el juego ya sabe dibujar), no código nuevo.
INSERT OR IGNORE INTO game_themes (id, name, config_json, active, updated_by, updated_at) VALUES
  ('navidad', 'Navidad',
   '{"label":"Navidad","bg":"#121722","ground":"#E9E6DF","hat":"santa","parts":["#F3EEE3"],"partAlpha":0.35,"hint":"Recoge filas de monedas de oro y esquiva bastones, arbolitos y muñecos de nieve","top":["cane","tree"],"bottom":["cane","tree","snowman"]}',
   0, 'system', 1796515200000),
  ('mina-de-oro', 'Mina de oro',
   '{"label":"Mina de oro","bg":"#15120D","ground":"#3A332A","hat":"helmet","parts":["#D9B44A"],"partAlpha":0.45,"hint":"Recoge filas de monedas de oro y esquiva bloques, picos y rocas dentadas","top":["blocks","spike","saw"],"bottom":["blocks","spike","saw"]}',
   0, 'system', 1796515200000);
