-- Seasonal campaign landing pages (the first is Black Friday). A campaign is one page the admin creates:
-- bilingual copy, a time window, a hero image, and a chosen set of pieces, each optionally at a campaign price.
-- D1 is the source of truth; the publish job exports `ready` campaigns to src/data/campaigns.json and Next
-- prerenders /campaigns/<slug> from it, like every other public page. Nothing here is read at request time.
--
-- Slugs are assigned once and never reused (an archived campaign keeps its row), because the URL is shared and
-- indexed. Paragraph fields are JSON arrays of strings (one entry per paragraph), exactly like article bodies.
-- Prices are never invented: `price_usd` / `was_price_usd` are what Dario typed. `was_price_usd` is shown only
-- when it is set, and the admin warns that it must be a real previous price.
CREATE TABLE IF NOT EXISTS campaigns (
  id             TEXT PRIMARY KEY,                    -- 'cmp-001', assigned in order, never reused
  slug           TEXT NOT NULL UNIQUE,                -- URL segment: /campaigns/<slug>
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'archived')),
  title_es       TEXT NOT NULL DEFAULT '',
  title_en       TEXT NOT NULL DEFAULT '',
  subtitle_es    TEXT NOT NULL DEFAULT '',
  subtitle_en    TEXT NOT NULL DEFAULT '',
  intro_es       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(intro_es)),
  intro_en       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(intro_en)),
  terms_es       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(terms_es)),
  terms_en       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(terms_en)),
  cta_label_es   TEXT NOT NULL DEFAULT '',
  cta_label_en   TEXT NOT NULL DEFAULT '',
  cta_message_es TEXT NOT NULL DEFAULT '',            -- the WhatsApp text the button pre-fills
  cta_message_en TEXT NOT NULL DEFAULT '',
  hero_image     TEXT NOT NULL DEFAULT '',            -- a path under /images/campaigns/ (static until photo upload exists)
  starts_at      INTEGER,                             -- unix ms; NULL = no start
  ends_at        INTEGER,                             -- unix ms; NULL = no end
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  updated_by     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_items (
  campaign_id    TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  item_id        TEXT NOT NULL REFERENCES items(id),
  position       INTEGER NOT NULL,
  price_usd      INTEGER CHECK (price_usd IS NULL OR price_usd >= 0),      -- campaign price; NULL = the catalog price
  was_price_usd  INTEGER CHECK (was_price_usd IS NULL OR was_price_usd >= 0),
  PRIMARY KEY (campaign_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_items_order ON campaign_items(campaign_id, position);

-- Audit trail, one row per changed field (values as JSON text), like item_events and content_events.
CREATE TABLE IF NOT EXISTS campaign_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id  TEXT NOT NULL,                         -- not a FK: events outlive a campaign
  field        TEXT NOT NULL,
  old_value    TEXT,
  new_value    TEXT,
  actor        TEXT NOT NULL,
  at           INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_campaign_events ON campaign_events(campaign_id, at);
