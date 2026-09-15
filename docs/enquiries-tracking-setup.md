# Enquiries tracking — production setup

The application code is in place ([db/schema.sql](../db/schema.sql), [src/lib/tracking.ts](../src/lib/tracking.ts), [src/app/api/go/whatsapp/route.ts](../src/app/api/go/whatsapp/route.ts)) and verified locally with `wrangler pages dev` against a local D1 emulation. What's left needs to run under the Cloudflare account that actually owns the `panamatreasures` Pages project — not `julioernestolv@gmail.com`, which is what this session's `wrangler` is authenticated as (same account mismatch that's currently blocking `npm run deploy`).

Run these once you're logged into the correct account (`wrangler login`, then verify with `wrangler whoami`):

## 1. Create the D1 database

```bash
npx wrangler d1 create panama-treasures-enquiries
```

This prints a `database_id` — save it, you'll need it in step 2.

## 2. Bind it to the Pages project

Cloudflare dashboard → Workers & Pages → the `panamatreasures` (or `panamatreasures-ecommerce` — confirm the actual project name here; the deploy script and one abandoned branch's fix commit disagree, and I couldn't verify which is correct without dashboard access) project → **Settings → Functions → D1 database bindings** → add binding:

- Variable name: `DB`
- D1 database: `panama-treasures-enquiries`

## 3. Create the table in production

```bash
npx wrangler d1 execute panama-treasures-enquiries --remote --file=db/schema.sql
```

## 4. Redeploy

```bash
npm run deploy
```

(This also needs the account-auth issue fixed first — same login problem as step 0 above.)

## Verifying it worked

After deploying, click any "Consultar"/"Inquire" link on the live site, then:

```bash
npx wrangler d1 execute panama-treasures-enquiries --remote --command "select * from enquiries order by id desc limit 5"
```

You should see a row with the `item_id` of whatever watch you clicked, the `channel` ('card', 'product-detail', 'float', 'footer', 'home', or 'sell-to-us'), and a `created_at` timestamp.

## What this does NOT do yet

- Nothing updates the `sold` column — that's intentionally deferred to the reports/insights layers (step 2-3 of [docs/tracking-reports-insights-spec.md](tracking-reports-insights-spec.md)), once there's an Access-gated place to do it from.
- No Cloudflare Access gating on anything yet — this step only adds the data-capture pipe. The gated reports/insights UI is separate work.
- If the `DB` binding is ever missing or D1 has an outage, the WhatsApp links still work — the route wraps the D1 insert in a try/catch specifically so tracking can never block a customer from reaching WhatsApp. You just won't get that row logged.
