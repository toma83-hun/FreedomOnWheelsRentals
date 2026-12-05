# Fleet content migration (owner's Outdoorsy listings → own website)

The owner authorised migrating their own listing text and photos. Outdoorsy is a **source only**. The website has no
Outdoorsy links, logos, redirects or booking functions, and stores no Outdoorsy image URLs. The rating is shown as
plain text with attribution.

## Status (2026-12-05)
| Item | 2020 Fleetwood Fortis (listing 398356) | 2012 Winnebago Adventurer (listing 501768) |
|---|---|---|
| Description, sleeping, amenities, solar/inverter/batteries, Starlink, kitchen & accessories, tanks, pickup/return | **Done**: `content/fleet/2020-fleetwood-fortis-33hb/listing.json` | **Waiting for source material** |
| Rating with attribution | **Done**: 4.95 from 20 reviews, as of 2026-12-05 | Waiting |
| Photos (56 / 19) | **Waiting**: see "Photos" below | Waiting |
| Visible on staging | Yes | Kept hidden until its content arrives, so no empty listing is shown |
| Host biography / business introduction | **Done**: About page (`content/business/about.json`) | — |

## How content is applied
`scripts/import-fleet-content.ts` runs on every staging deploy, right after the database migration.
- Each file version is applied once.
- If the owner edited a record in the dashboard after the last import, that record is not overwritten; the script reports it.
- Pricing, availability, fees, deposits, insurance, pets, cancellation terms and other booking policies are never set by the import. They stay dashboard-only, and a unit test enforces this.
- Photos in `content/fleet/<slug>/photos/` go through the normal pipeline: duplicates are removed by perceptual hash, metadata and GPS are stripped, and images are converted to WebP at quality 82 (max 2000 px) with responsive copies. A private high-quality original is kept. Everything is stored in the site's own Google Cloud Storage bucket.
- The first exterior photo of the first RV becomes the homepage hero, replacing the illustration. Every RV with photos gets a gallery.

### Photos: where they must go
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
