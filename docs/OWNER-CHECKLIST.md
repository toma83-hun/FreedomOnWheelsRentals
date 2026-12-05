# Owner checklist (the only list you need)

Updated 2026-12-05. This replaces the earlier checklists. OWNER-INPUTS.md and LAUNCH-READINESS.md §3 now point here.

It lists only what needs **you**: decisions, accounts in your name, and approvals. Everything else is done or is ours to do.
Nothing has been bought, published or switched on. Live payments are off and the site is not public.

Almost every item is a setting in the **owner dashboard** (`/admin`). No code changes are needed. Where the dashboard holds a
**DRAFT** value, it came from your brief or from us. It is **not approved**, and the live site will not take bookings until you approve it.

---

## A. Photos and listing text (the biggest gap)
- [ ] **Import the Outdoorsy photos yourself, in one go** (Outdoorsy blocks downloads from our servers). Follow **PHOTO-IMPORT.md**:
  open each listing in Chrome on a computer, paste the script into the browser console, and it downloads every photo at full size plus the listing text.
  Then in **Admin → Fleet → (RV) → Photos**, press **Choose a folder** and select the downloaded folder. Duplicates are skipped automatically, full-size originals are kept privately, and web sizes are made.
  Only use photos you took or have permission to use. Fortis: 56 photos, Winnebago: 19.
- [ ] Choose the cover photo (strongest exterior) with the **Cover / move up** buttons. The first photo is used on the homepage and cards.
- [ ] Compare the downloaded `rv-listing-text.txt` with the description, specs and amenities in the dashboard, and correct anything that differs.

## B. Confirm the draft settings (dashboard, about 20 minutes)
Each line shows what is filled in now. Change anything that's wrong, then tick the approval box.

**Admin → Fleet → Fortis → Rates & rules**
- [ ] Nightly rate: **$299, unconfirmed placeholder**. Set your real price. Fri/Sat rate: same as weekdays.
- [ ] Minimum nights: **2**. Prep days between rentals: **0**.
- [ ] Security deposit: **$1,000** (draft, from your brief).
- [ ] Mileage: **100 miles/night included**, then **$0.45/mile** (draft, from your brief).
- [ ] Generator: **unlimited, included** (draft, from your brief). The website does not mention the generator until you tick
  "Show generator allowance" in Admin → Settings.
- [ ] Pets: currently "on request". Choose Allowed or Not allowed.
- [ ] Check every spec, amenity and description line. Then tick **"I've verified the specs and description are accurate."**

**Admin → Pricing → Fees**
- [ ] Pet fee: **$30 per night**, only when pets come (draft).
- [ ] Tank dumping fee: **$100**, "when applicable": never in the quote, shown to you on the booking after the trip (draft).
- [ ] Cleaning, preparation and delivery fees: currently **off**. Turn them on with amounts, or leave them off.
- [ ] Seasonal, holiday or event rates and their minimum nights: none set. Add them under "Rate rules" if you want them.
- [ ] Taxes you must collect: none set. Ask your accountant; we do not advise on this.
- [ ] Then tick **"Pricing confirmed"** in the first panel of the Pricing page (payment schedule).

**Admin → Settings → Booking rules**
- [ ] Owner approval for every request: **on** (instant approval off), as in your brief.
- [ ] Reservation payment: **30%** at approval, balance **14 days** before pickup (Admin → Pricing). Requests hold dates for **48 h**; guests pay within **48 h** of your approval.
- [ ] Pickup and return times: **empty**. Fill in, e.g. "2–5 pm" and "by 11 am".
- [ ] Fuel and propane: "Return the RV with the fuel and propane at the same levels as at pickup." (draft, from your brief).
- [ ] Cancellation refunds: draft **30+ days: 100%, 14–29 days: 50%, under 14 days: 0%**. Set your real policy.
- [ ] Deposit method: draft **card hold placed 1 day before pickup**. Card holds lapse after about 7 days, so for long trips consider "Charge, refund after return".
- [ ] Minimum driver age: **not set**. Driver's license upload: **required**. Proof of insurance: **not required**.
- [ ] Insurance wording shown to guests: **empty**. You write it; we don't recommend or arrange insurance.
- [ ] Then tick **"I approve these booking, deposit and cancellation policies."**

**Admin → Settings → Business details**
- [ ] Public phone and email (both empty now). Street address stays private unless you fill it in. Service areas: remove any that aren't true.
- [ ] Hours (optional) and social links (optional).

**Admin → Calendar & prices** (daily pricing and availability, works on your phone)
- [ ] Tap days (or switch to **Range**) and set a price for those nights, adjust them by % or $, block them, or reset them to your standard rates. A day's own price always beats general rules. Changes are live immediately.
- [ ] Block dates you're using yourself or that are booked on a marketplace. Calendars are kept in step by hand.
- [ ] Optional: a last-minute discount (Admin → Pricing): % off for nights starting within N days. Off by default.
- Confirmed bookings keep the price they were approved at. A guest whose quote changed while viewing is asked to review the new total.
- [ ] On your phone, open `/admin`, then Chrome menu ⋮ → **Add to Home screen / Install app**. It opens like an app ("FOW Owner").

## C. Documents to approve (ideally after a lawyer's review)
- [ ] **Rental agreement** (Admin → Agreements): edit, then press Approve. Guests can't sign on the live site until you do.
- [ ] **Rental policies, Terms, Privacy** pages (Admin → Content): replace the bracketed "[Owner to …]" lines, add a privacy-request email, then mark each approved.
  Until then the live site shows "This page is being finalized".

## D. Accounts only you can open (all free; never paste passwords or keys into chat or email)
Do these in order. Tell us when each is done, and we connect it.
1. [ ] **GitHub (private repository).** Create an empty private repo (e.g. `freedomonwheels-rentals`) and connect GitHub to Claude
   (claude.ai → Settings → Connectors → GitHub). We then push the full history. Today the code exists only in this workspace plus the backup bundle. **This is the most urgent account.**
2. [ ] **Domain.** Confirm the name (`freedomonwheelsrentals.com` was the candidate; we could not check availability) and register it yourself
   at Cloudflare Registrar (at-cost price, about $10–11 a year, the only expected recurring cost). We will not buy it for you.
3. [ ] **Hosting (Option A, $0/month, already approved by you):** Google Cloud (a card is required for identity; we set a $1 budget alert), Neon (database), Cloudflare (front and file storage), Backblaze B2 (backups). Turn on two-step sign-in everywhere.
4. [ ] **Resend** (email): verify the domain (DNS records in Cloudflare). Give us 2 inboxes you can read: the business inbox and a test guest address.
5. [ ] **Stripe in TEST mode only:** the test secret key (`sk_test_…`) and webhook secret go into the hosting secret file, never into chat. We test with Stripe's test cards only.
6. [ ] **Backup passphrase:** choose one and keep it in a password manager **and** on paper.
7. [ ] Optional, after launch: Google Search Console, Bing Webmaster Tools, Google Business Profile (as a service-area business).

## E. The three "go" decisions (we ask you once for each)
1. [ ] **Turn on online booking.** Tick "Accept online booking requests" (Admin → Settings). The status panel there lists anything still missing.
   It stays closed until B and C are approved, even if you tick it. While closed, guests can still send an inquiry with their dates.
2. [ ] **Put the website online** at your domain, after we have run the full test pass there with Stripe test cards and real test emails.
3. [ ] **Take real payments.** A separate, later decision. The software refuses live Stripe keys until you give it.

## Already decided (no action)
- Outdoorsy and RVshare are content sources only. There are no links, branding or booking from them on your site. Calendars are kept in step by hand.
- No paid ads, no paid subscriptions. Insurance is yours to arrange.
- No invented reviews, ratings or amenities. Reviews appear only from real guests who agreed.
