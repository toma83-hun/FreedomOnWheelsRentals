# Fleet content migration (owner's Outdoorsy and RVshare listings → own website)

The owner authorised migrating their own listing text and photos. Outdoorsy and RVshare are **sources only**. The website has no
marketplace links, logos, redirects or booking functions, and stores no marketplace image URLs. Ratings and reviews are
shown as plain text with attribution.

## Status (2026-12-05)
| Item | 2020 Fleetwood Fortis | 2012 Winnebago Adventurer 35P |
|---|---|---|
| Sources | Outdoorsy 398356 (text, rating); RVshare 1706166 (photos, reviews, rating) | RVshare 1763678 (text, photos, review, rating). Outdoorsy 501768 not read: this session's permission check blocked the Outdoorsy download |
| Description, beds, amenities, power, Starlink, kitchen and gear, tanks, pickup location | **Done** | **Done** |
| Photos | **49 genuine photos.** The 2 floorplan drawings (an RVshare stock image and a Fleetwood brochure drawing) were left out | **16 images**: 17 single images, 1 near-duplicate removed, the 2 collages left out. **All are AI-generated** according to their embedded OpenAI content credentials (C2PA). Published unlabelled at the owner's explicit instruction |
| Ratings (plain text, attributed) | Outdoorsy 4.95 (20 reviews); RVshare 5.0 (4 reviews) | RVshare 5.0 (1 review) |
| Guest reviews (quoted word for word, first name + initial, source and date, no reviewer photos) | 4 from RVshare | 1 from RVshare |
| Visible on staging | Yes | Yes |
| Host biography / business introduction | **Done**: About page | — |

Owners can change or remove ratings, and remove individual reviews, in Admin → Fleet → *Marketplace ratings & reviews*.

**Review text** is quoted unedited, typos included, because it is the guests' writing. RVshare's and Outdoorsy's terms may restrict reusing reviews posted on their sites; the owner accepted this when asking for the transfer.

## How content is applied
`scripts/import-fleet-content.ts` runs on every staging deploy, right after the database migration.
- Each file version is applied once.
- If the owner edited a record in the dashboard after the last import, that record is not overwritten; the script reports it.
- Pricing, availability, fees, deposits, insurance, pets, cancellation terms and other booking policies are never set by the import. They stay dashboard-only, and a unit test enforces this.
- Photos in `content/fleet/<slug>/photos/` go through the normal pipeline: duplicates are removed by perceptual hash, metadata and GPS are stripped, and images are converted to WebP at quality 82 (max 2000 px) with responsive copies. A private high-quality original is kept. Everything is stored in the site's own Google Cloud Storage bucket.
- The first exterior photo of the first RV becomes the homepage hero, replacing the illustration. Every RV with photos gets a gallery.

### Photos: adding more
Put the files in `content/fleet/<slug>/photos/`, named `NN-category-short-description.jpg`. Category is one of `exterior`, `interior`, `amenity` or `other`. Examples:
- `01-exterior-lakeside-front.jpg`
- `14-interior-king-bed.jpg`

Use the order of the listing gallery; `01` must be the strongest exterior shot. Include only photos the owners took or have rights to. **Do not include guest/review photos.**

## Conflicts found in the source: flagged, NOT corrected
Please confirm each one in Admin → Fleet. Text that contradicts itself was kept as the owner wrote it, except for the rows marked *left out*.

| # | Topic | What the sources say | What the website shows now |
|---|---|---|---|
| 1 | Engine | Description: "Powerful **V10** Godzilla engine". Ford's "Godzilla" engine is a 7.3 L **V8**; the earlier Ford V10 is the 6.8 L Triton. Both can't be right | Owner's sentence kept in the description. No engine in the spec table |
| 2 | Slide-outs | Outdoorsy feature list: **0** slide-outs. Earlier site draft: **2** | *Left out* (not stated anywhere) |
| 3 | Generator | Description: "Say goodbye to noisy generators". Feature list: generator **yes**, unlimited generator use. Earlier draft: "Onan 5.5 kW generator" | Opening line kept. No generator claim in amenities or specs |
| 4 | Beds | Description: king, queen over cab, **sofa bed**, dinette bed. Feature list: king 1, queen 1, **twin 1**, dinette 1, fold-out sofa **0** | Description wording |
| 5 | Model | Outdoorsy: "Fleetwood Fortis" (no floorplan). Site name and address use "**33HB**" | Spec table says "Fleetwood Fortis". Name and URL unchanged until confirmed |
| 6 | Outdoor TV | "a 50" outdoor **TVs**" (plural with "a") | Kept as written ("50" outdoor TVs"). Amenity list says "Outdoor TV" |
| 7 | Camping table | "**6"** folding camping table" (probably 6 ft) | *Left out* of the equipment list. Description kept |
| 8 | "LED headlights" | In the camping-gear list (probably headlamps) | Description kept. *Left out* of the equipment list |
| 9 | Propane | Feature list: propane tank **50** (gal?), which is unusually large for this coach | *Left out* |
| 10 | Bathroom sink | "1.5 bathrooms", but the feature list says bathroom sink **no** | "1.5 bathrooms" |
| 11 | Inverter brand, Wi-Fi gear, coffee machine | Earlier draft: "dual **Victron**", "WiFi Ranger", "Winegard Air 360", "Nespresso". Outdoorsy: "2 × 3,000 W inverters", "coffee maker, kettle" | Outdoorsy wording only. Brands removed. The FAQ still mentions WiFi Ranger / Winegard (Admin → Content → FAQ) |
| 13 | Pickup time | Outdoorsy: pickup **10 am**. RVshare: pickup **11 am**. Both: drop-off 10 am | Times removed from the description ("confirmed with your booking"). Set them in Admin → Settings |
| 14 | Slide-outs (update to #2) | RVshare listing: **2** slides. Outdoorsy: 0. The control-panel photo lists "slide rooms" and "generator auto start" | Still not stated |
| 15 | GVWR / weights | Outdoorsy 20,000 lb; RVshare **22,000 lb**, dry weight 8,001 lb (implausible), height 154 (inches?) | GVWR 20,000 lb (Outdoorsy) |
| 16 | Host name | Outdoorsy bio: "my wife, **Barbie**". RVshare bio: "my wife, **Barbara**" | Kept "Barbie" and signed "Tamas and Barbie". Please confirm |
| W1 | Winnebago sleeping | "Sleeps 4", yet lists king + "additional queen sleeping area" + dinette. RVshare bed list: king, sofa bed, dinette | Sleeps 4; beds as described |
| W2 | Winnebago weights | Dry weight 21,000 lb vs GVWR 22,000 lb (implausible) | GVWR only |
| W3 | Winnebago generator | "Free generator use / unlimited use included" is a pricing term | Generator listed. The free-use promise is not published |
| W4 | Winnebago pickup | Pickup and drop-off 9 am (Fortis: 10/11 am) | Not published |
| 12 | About page | Bio speaks of "our RV" (one vehicle) and is unsigned; signed "Tamas and Barbie" from the host profile | Owner to confirm the wording now that there are two RVs |

## Listing policies NOT published (confirm in the dashboard first)
These come from the Outdoorsy listing. They are business terms, so they stay off the site until the owner sets them in the dashboard:
- Outdoorsy nightly price $309
- Security deposit $1,500 (the site draft has $1,000)
- Prep/cleaning fee $250 ("cleaning the RV inside and outside, replenish supplies, disinfecting, tire and engine-fluid check")
- 100 miles/day included, then $0.45/mile
- Delivery within 20 miles at $5/mile, minimum $200
- Minimum renter age 25
- "Strict" cancellation
- Returning-customer 10% discount
- Early pickup / late return add-ons
- Tire damage is the renter's responsibility, with a professional evaluation if disputed
- RVshare listing: from $299–305/night
- Winnebago: Burning Man pricing ($1,500/night, $2,000 cleaning, $3,000 deposit, $3,000 Reno delivery) and "message first" rule; free unlimited generator use; returning-guest loyalty discounts; early/late add-ons and delivery

## Owner decisions (2026-12-06)
| Topic | Decision | Applied |
|---|---|---|
| Engine | V10 | Fleetwood description and specs say "V10". "Godzilla" was dropped because Ford uses that name for its 7.3 L V8 |
| Fleetwood slide-outs | 2 | Specs and amenities |
| Generator | Both RVs have one; use is free | Description, specs, amenities; unlimited generator hours at $0 in the dashboard |
| "33HB" | It's the floorplan/model, not part of the name | Name "Fleetwood Fortis"; model "Fortis 33HB" in specs. The web address keeps …-33hb |
| Host name | Barbie | About page unchanged |
| Winnebago beds | 3 beds, sleeps 5, dinette for kids | Sleeps 5; specs and description |
| Pickup/return times | Fleetwood 10 am / 10 am; Winnebago 9 am / 9 am | Per-RV times in Admin → Fleet |
| Flexible pickup | +2 hours: $150 Fleetwood, $100 Winnebago | Optional extras, per RV |
| Prep fee | $250 per trip, both RVs | Admin → Pricing → Fees |
| Security deposit | $1,500 Fleetwood, $1,000 Winnebago; collected at pickup; returned within 72 hours after drop-off, minus any fees owed | Admin → Fleet and Admin → Settings |
| Mileage | 100 miles/night included; then $0.45/mile Fleetwood, $0.35/mile Winnebago | Admin → Fleet |
| Pets | Allowed in both; $15 per pet per night | Admin → Fleet and Admin → Pricing. The booking form asks how many pets (up to 4) |
| Payments | 50% at booking, 50% at pickup | Admin → Pricing (reservation 50%, balance due 0 days before pickup) |
| Cancellation | Reservation payment refunded in full if cancelled more than 14 days before pickup; forfeited after that | Admin → Settings (tiers 15 days: 100%, 0 days: 0%) |
