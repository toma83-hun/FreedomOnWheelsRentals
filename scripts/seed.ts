/**
 * Seeds the database with the owner-provided fleet facts, DRAFT configuration and TEST accounts.
 * Safe to re-run: it only inserts rows that don't exist yet.
 *
 * Everything not provided by the owner is either left empty or flagged as unverified/draft.
 * Usage: npm run db:seed
 */
import { Client } from "pg";
import { hash } from "@node-rs/argon2";
import { loadEnv } from "./env";
import { AGREEMENT_TEMPLATE_V1, GUIDE_DRAFTS, FAQS, CONTENT_BLOCKS } from "./seed-content";

loadEnv();

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const one = async <T>(sql: string, p: unknown[] = []) => ((await c.query(sql, p)).rows[0] ?? null) as T | null;

  // ---------- Accounts (TEST DATA) ----------
  const production = process.env.NODE_ENV === "production" || process.env.SITE_MODE === "live";
  if (production && (!process.env.SEED_ADMIN_EMAIL || !process.env.SEED_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD.length < 14)) {
    throw new Error("In production set SEED_ADMIN_EMAIL and a strong SEED_ADMIN_PASSWORD (14+ chars). Test defaults are refused.");
  }
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "owner@example.test";
  const adminPw = process.env.SEED_ADMIN_PASSWORD ?? "Preview-Owner-2026!";
  const pwHash = await hash(adminPw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  let admin = await one<{ id: string }>("SELECT id FROM users WHERE lower(email)=lower($1)", [adminEmail]);
  if (!admin) admin = await one("INSERT INTO users(email, name, role, password_hash) VALUES ($1,'Owner (test account)','admin',$2) RETURNING id", [adminEmail, pwHash]);
  // TEST customer account: development/preview only, never in production.
  if (!production) {
  const custPw = await hash("Preview-Guest-2026!", { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await c.query("INSERT INTO users(email, name, phone, role, password_hash) VALUES ('guest@example.test','Test Guest','(555) 010-0000','customer',$1) ON CONFLICT DO NOTHING", [custPw]);
  }

  // ---------- Business as vehicle owner (100% share; third-party owners can be added later, e.g. 60/40) ----------
  let biz = await one<{ id: string }>("SELECT id FROM vehicle_owners WHERE is_business");
  if (!biz) biz = await one("INSERT INTO vehicle_owners(name, is_business, owner_share_bps) VALUES ('FreedomOnWheels Rentals Corp.', true, 10000) RETURNING id");

  // ---------- Fleet ----------
  const fortis = await one<{ id: string }>("SELECT id FROM vehicles WHERE slug='2020-fleetwood-fortis-33hb'");
  let fortisId = fortis?.id;
  if (!fortisId) {
    const v = await one<{ id: string }>(
      `INSERT INTO vehicles (slug, name, year, make, model, vehicle_class, length_ft, sleeps, tagline, description, specs, amenities, included_equipment, rules,
         is_active, data_verified, owner_id, sort_order, base_nightly_cents, weekend_nightly_cents, min_nights, turnaround_days,
         included_miles_per_night, extra_mile_cents, generator_hours_per_night, extra_generator_hour_cents, security_deposit_cents, seo_title, seo_description)
       VALUES ('2020-fleetwood-fortis-33hb', 'Fleetwood Fortis 33HB', 2020, 'Fleetwood', 'Fortis 33HB', 'Class A motorhome', 35, 6,
         'Off-grid luxury: Starlink, big solar and dual 3,000-watt inverters',
         $1, $2, $3, '[]'::jsonb, '{"petsAllowed": null, "smokingAllowed": false}'::jsonb,
         true, false, $4, 1, 29900, NULL, 2, 0, 100, 45, NULL, 0, 100000,
         'Fleetwood Fortis 33HB Class A RV Rental in San Diego | Starlink & Solar',
         'Rent a 2020 Fleetwood Fortis 33HB Class A motorhome direct from the owner in San Marcos, CA. King bed, 1.5 baths, washer/dryer, Starlink, solar and dual Victron inverters.')
       RETURNING id`,
      [
        `The 2020 Fleetwood Fortis 33HB is a roughly 35-foot Class A motorhome set up for comfortable travel on and off the grid.

## Built for off-grid comfort
Solar power, dual Victron 3,000-watt inverters and an Onan 5.5 kW generator keep the lights, coffee and devices running at campsites without hookups. A 100-gallon fresh water tank gives you room to stay out longer.

## Stay connected anywhere
Starlink satellite internet, a WiFi Ranger and a Winegard Air 360 antenna make it practical to work remotely or stream from places where cell service is thin.

## Home comforts
A king-size bed, one full and one half bathroom, a washer and dryer, two slide-outs for extra living space, an outdoor TV and a Nespresso coffee machine.`,
        JSON.stringify({
          "Year": "2020", "Make / model": "Fleetwood Fortis 33HB", "Class": "Class A motorhome", "Length": "Approx. 35 ft",
          "Slide-outs": "2", "Bed": "King-size", "Bathrooms": "1 full + 1 half", "Fresh water tank": "100 gal",
          "Gray water tank": "50 gal", "Black water tank": "50 gal", "Fuel tank": "80 gal", "Generator": "Onan 5.5 kW",
          "Inverters": "Dual Victron 3,000 W", "Solar": "Yes",
        }),
        JSON.stringify(["King-size bed", "Full bathroom + half bathroom", "Washer and dryer", "Two slide-outs", "Outdoor television",
          "Starlink internet", "WiFi Ranger", "Winegard Air 360", "Nespresso coffee machine", "Solar power", "Dual Victron 3,000 W inverters", "Onan 5.5 kW generator"]),
        biz!.id,
      ],
    );
    fortisId = v!.id;
  }
  await c.query(
    `INSERT INTO vehicles (slug, name, year, make, model, vehicle_class, description, is_active, data_verified, owner_id, sort_order, tagline)
     VALUES ('2012-winnebago-adventurer', 'Winnebago Adventurer', 2012, 'Winnebago', 'Adventurer', 'Class A motorhome',
       'Specifications, photos and pricing for this motorhome are being verified with the owner and will be published soon.', false, false, $1, 2,
       'Details coming soon') ON CONFLICT (slug) DO NOTHING`, [biz!.id]);

  // ---------- Fees & taxes: placeholders, INACTIVE until the owner sets amounts ----------
  const feeCount = await one<{ n: number }>("SELECT count(*)::int n FROM fees");
  if (!feeCount?.n) {
    await c.query(`INSERT INTO fees (code, name, calc, amount_cents, applies, taxable, is_active, sort_order, description) VALUES
      ('cleaning','Cleaning fee','flat',0,'always',true,false,1,'Set amount in Admin → Pricing'),
      ('preparation','Preparation fee','flat',0,'always',true,false,2,'Set amount in Admin → Pricing'),
      ('pet','Pet fee','per_night',3000,'pets',true,true,3,'DRAFT (proposed, not approved): per night when the guest brings pets'),
      ('delivery','Delivery fee','per_mile',0,'delivery',true,false,4,'Charged per delivery mile'),
      ('dump','Tank dumping fee','flat',10000,'optional',true,true,5,'DRAFT (proposed, not approved): charged after the trip only if the tanks come back full')`);
  }
  const taxCount = await one<{ n: number }>("SELECT count(*)::int n FROM taxes");
  if (!taxCount?.n) await c.query("INSERT INTO taxes(name, rate_bps, is_active) VALUES ('Sales tax (rate to be confirmed by owner/accountant)', 0, false)");

  // ---------- Agreement template (DRAFT) ----------
  await c.query(
    `INSERT INTO agreement_templates(name, version, body, status, change_note, created_by)
     VALUES ('RV Rental Agreement', 1, $1, 'draft', 'Initial draft generated for development — requires owner and attorney review', $2)
     ON CONFLICT (name, version) DO NOTHING`, [AGREEMENT_TEMPLATE_V1, admin!.id]);

  // ---------- CMS ----------
  const faqCount = await one<{ n: number }>("SELECT count(*)::int n FROM faqs");
  if (!faqCount?.n) {
    let i = 0;
    for (const f of FAQS) await c.query("INSERT INTO faqs(category, question, answer, is_published, sort_order) VALUES ($1,$2,$3,$4,$5)", [f.category, f.q, f.a, f.published, i++]);
  }
  for (const [k, v] of Object.entries(CONTENT_BLOCKS)) await c.query("INSERT INTO content_blocks(key, value) VALUES ($1,$2) ON CONFLICT DO NOTHING", [k, v]);
  for (const g of GUIDE_DRAFTS) {
    await c.query(
      `INSERT INTO posts(type, slug, title, excerpt, body, status, seo_title, seo_description, reviewed_note)
       VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8) ON CONFLICT (slug) DO NOTHING`,
      [g.type, g.slug, g.title, g.excerpt, g.body, g.seoTitle, g.seoDescription, "DRAFT — fact-check details (fees, rules, seasons) against official sources and have the owner review before publishing."]);
  }

  console.log("\nSeed complete.");
  console.log(`  Admin: ${adminEmail}${production ? "" : ` / ${adminPw} (TEST)`}`);
  if (!production) console.log("  Customer (TEST): guest@example.test / Preview-Guest-2026!");
  console.log(`  Fortis id: ${fortisId}`);
  await c.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
