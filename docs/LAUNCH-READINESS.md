# Launch readiness: direct booking with owner approval (December 5, 2026)

**Status: not ready for the production switch-over yet.** The booking path itself works and is tested, but the
domain, hosting accounts, Stripe, email provider, photos and your business decisions are still missing. Nothing has
been deployed, bought, or switched on. Live payments remain disabled.

## 1. What changed in this release

### Booking and payment flow
- **Amounts before the request.** The quote and the request page now show, as separate lines:
  - the rental total;
  - "Due now: $0";
  - the amount due once you approve;
  - the remaining balance and its due date;
  - the refundable security deposit.

  The same block appears again on the trip page before the guest pays.
- **Deposit wording.** The old "Set by owner" text is gone. The deposit shown always matches what the booking stores: a dollar amount, "None", or (in preview) "$0 (not yet set by the owner)".
- **Cancellation terms before payment.** The terms are shown in plain English before the request, before payment and on the trip page.
  - The wording comes from the same rules as the refund estimate. A unit test checks that both agree at every boundary.
  - While the policy is a draft, the terms are labelled "Draft, not yet approved" and **no refund amount is promised**. This fixes the "$0 refund ten days out" estimate built on draft tiers.
- **Payment banner.** "We're confirming your payment" now appears only while a payment is actually unsettled, for example while the Stripe webhook hasn't arrived. Once settled, the guest sees "Payment received. Your booking is confirmed." The page refreshes by itself for up to about a minute while waiting.
- **Payment labels.** Plain-English labels are used everywhere: "Rental payment in full", "Reservation payment", and so on. This covers the guest pages, owner pages, the finance ledger, emails and Stripe line items.
- **Approval email.** It now states the amount due, the payment deadline (Pacific time) and the later balance, and links to the trip page with the secure pay button.

### Email delivery visible to the owner
- Every email records its outcome:
  - "Accepted by email provider";
  - "Failed", with the provider's error;
  - "Not sent: no email provider connected".

  "Accepted" is the strongest signal an app gets from SMTP. It is not proof the message reached the inbox (see section 3).
- After you approve a booking, the confirmation message says whether the payment-link email went out, for example "Approved FOW-…. The payment-link email was NOT emailed: no email provider is connected. Contact the guest yourself."
- The owner booking page shows the payment-link email status and has a full **Emails** panel with **Try sending again** buttons.
- The **Today** dashboard shows an alert listing undelivered emails from the last 14 days.
- Owner alerts now **always** go to the business inbox (`OWNER_ALERT_EMAIL`). Push notifications are extra; before, email was only a fallback when push failed.
- A notification failure can no longer break a booking request, approval or payment. The record is saved first.

### Storefront
- **Homepage first screen.** The eyebrow line reads "Class A motorhome · Pickup in San Marcos, California", the heading reads "Rent our 2020 Fleetwood Fortis 33HB", and the primary **Check availability** button goes straight to the Fortis calendar (`/rvs/2020-fleetwood-fortis-33hb#availability`) while it is the only published RV. The header button goes to the same place; on phones it reads "Dates".
- **Hero image.** When photos exist, the homepage hero uses the Fortis lead photo, loaded first. Until then it keeps the brand illustration.
- **Listing gallery.**
  - With photos: a grid on desktop and a swipeable strip on phones, lead photo loaded first.
  - Without photos: no empty box and no "photos will appear here" text.
  - Phones also get a **Check availability** button near the top that jumps to the calendar.
- **Placeholders removed.**
  - "More motorhomes coming soon", "Owner photos coming soon" and "Listing details are being verified by the owner" are gone.
  - Guides, Blog and Reviews links are hidden from the header and footer until they have published content.
- **Unconfirmed prices hidden.** The seeded rate and mileage price ($299/night, $0.45/mile) and the card price are shown publicly only after you tick "Pricing confirmed".
- **Booking still closed on the live site.** Quotes are withheld (also in `/api/quote`), and guests see **Request a quote for your dates**. That button carries the RV and the selected dates into the contact form.
- **Contact form improvements.**
  - Optional pickup and return dates, plus "My dates are flexible".
  - Duplicate submits are ignored (one token per form, enforced by the database).
  - Spam protection: honeypot and rate limit.
  - Clear error messages.
  - The confirmation says it is not a reservation.
  - The inquiry is saved before the email is sent.
  - The owner's inquiry list shows the RV, the dates and the contact details.

### Search and production safety
- **Titles.** Duplicate brand names are fixed. Titles that already contain "FreedomOnWheels" are no longer suffixed again.
- **Metadata built per request.** Canonical URLs, Open Graph, Twitter cards, structured data, the sitemap and robots.txt all use `APP_URL` at run time, so nothing from build time (such as localhost) can leak into them.
- **Startup guard.** A **live** site refuses to start if `APP_URL` is missing, isn't https, or is localhost, a private address or a `trycloudflare.com` address. It also refuses if preview-only settings are present (`PREVIEW_ACCESS_PASSWORD`, `ALLOW_HTTP_PREVIEW`).
- **Legal pages.** Draft policy, terms and privacy pages are **not shown on the live site**; visitors see a short "being finalized" note instead. They join the sitemap only once approved.
- **Booking safety lock.** Before real booking requests are accepted, the lock now also requires approved policies, terms and privacy pages.

### Bugs found and fixed during verification
1. **Revenue missing from owner reports.** Reports compared payment times against midnight **UTC**. Between about 4–5 pm and midnight Pacific, that day's payments were missing from "Revenue · 30d", the finance page and analytics. Periods are now Pacific calendar days.
2. **Phone header overlap.** On phones about 360 px wide, the header button overlapped the logo. It now fits from 340 px up. Below that, the header button is hidden and the hero and listing buttons remain.

### Photo importer (ready, not yet used)
`npm run photos:import -- 2020-fleetwood-fortis-33hb <folder>`. Add `--dry-run` first to see the plan. What it does:
- Files are imported in name order. Name them `NN-category-description.jpg`, for example `01-exterior-front.jpg` or `05-interior-king-bedroom.jpg`.
- It keeps only the largest copy of the same picture (perceptual duplicates).
- It flags anything narrower than 1,200 px.
- It strips location data and makes WebP copies at 480, 960 and 1,600 px.
- It writes alt text from the file name.
- It attaches the photos to the right RV and never changes publishing status.

Tested on synthetic images.

**The Outdoorsy photos could not be imported.** Outdoorsy's security service blocks automated downloads from this environment ("Sorry, you have been blocked"). That block was not bypassed. See section 4 for what to send instead.

## 2. Verification results

| Check | Result |
|---|---|
| Unit and integration tests (real PostgreSQL) | **82 passed**, 6 skipped (the S3 storage tests need an S3 endpoint) |
| New Stripe-shaped tests through the **signed** webhook route | Pass. See the detail below this table |
| Existing end-to-end suite, desktop and phone (request → approve → simulated pay → upload → sign → refund; access control; offline; owner two-step sign-in) | **14 passed**, 2 skipped by design |
| Launch walkthrough on the production build (preview server, plus a live-mode stand-in at `https://www.freedomonwheelsrentals.com`) | **32 of 32 passed**. Covers the first screen, the CTA target, no placeholders, header fit at 320/360/384/412 px, the phone jump to the calendar, closed booking with dates carried into the contact form, the test inquiry, and that guests can't request or reach simulated payment on live. Also covers the itemized quote, cancellation terms before request and payment, the approval-versus-email message, the payment-email status, the banner and labels, the dashboard email alert, and the owner seeing the inquiry |
| Live-mode metadata | Titles not duplicated. Canonical, Open Graph, Twitter, structured data, sitemap and robots all use the permanent origin; 0 occurrences of "localhost" |
| Indexing | Account, login, admin, booking and payment pages are `noindex`. The whole preview is `noindex` and robots-disallowed |
| Live startup guard | With `APP_URL=http://localhost:3000` the live server refuses to start (exit 1), as designed |
| Visible prices on the live site before "Pricing confirmed" | None |

The Stripe-shaped tests cover:
- unsigned deliveries are rejected;
- a successful payment updates the booking, calendar, ledger and finance revenue **exactly once**, even when Stripe redelivers the same event or sends a second event for the same session;
- the guest and the business inbox each get exactly one payment email;
- a failed payment leaves the booking awaiting payment with the dates still held, nothing reaches the ledger, and a late "completed" event doesn't confirm it;
- another guest can't take held dates, and once the hold expires the dates are released and can be requested again;
- overlapping requests can't produce two confirmed bookings;
- a failure at the email provider is recorded and a retry succeeds.

**Not verified, and why:**
- **Real Stripe test mode.** It needs your Stripe test keys. Real checkout pages, Stripe's own webhook signing and its test cards (such as 4242…, or 4000 0000 0000 0002 for a decline) have not run yet.
- **Delivery to a real inbox.** No email provider is connected. The tests used a local SMTP stand-in.
- **Permanent domain and production HTTPS.** No domain is registered or connected.
- **Agreement and document workflow with your approved versions.** These are verified only with the draft agreement and synthetic files, because nothing is approved yet.

## 3. What I need from you

> **Superseded 2026-12-05:** the consolidated, current owner list is **OWNER-CHECKLIST.md**. Draft defaults from Assignment #005 are now filled in the dashboard as unapproved drafts.

### A. Business decisions (one batch; nothing seeded will be copied into production)
1. **Nightly rate**, and any weekend, seasonal or holiday rates. Is $299/night correct? (It came from the marketplace listing and is unconfirmed.)
2. **Minimum nights** (currently 2) and **mileage**: is it 300 miles/night included, then $0.45/mile? Also the generator allowance, if any.
3. **Fees and tax:** cleaning, prep, pet or delivery fees (amounts, or none), and whether sales or rental tax applies and at what rate. Please confirm with your accountant. I won't guess.
4. **Security deposit:** the amount, and how to collect it: card hold (recommended; it can be placed about one day before pickup), charge and refund, or in person.
5. **Payment schedule:** the share due on approval (draft: 30%), when the balance is due (draft: 14 days before pickup), and how long a guest has to pay after approval (draft: 48 hours).
6. **Cancellation terms**, by days before pickup and refund percentage (draft: 30+ days 100%, 14–29 days 50%, under 14 days 0%). Also say whether the deposit is always refunded on cancellation.
7. **Driver eligibility:** minimum age, licence requirements, additional drivers.
8. **Insurance requirements for renters:** what guests must have or show. I won't research or recommend insurance products. I only need your requirement as you want it stated.
9. **Pet, smoking and event rules.**
10. **Public contact details:** business phone, business email, the **designated inbox for booking alerts**, and pickup and return hours.

### B. Pages and documents to approve
I won't mark any of these approved on your behalf. You approve them in **Admin → Content** and **Admin → Agreements**.

| Page | Unresolved fields |
|---|---|
| Rental policies (`/policies`) | "[Owner to insert the official cancellation policy.]", "[Owner to confirm minimum age, license and approved-driver requirements.]", "[Owner to confirm pet policy, the no-smoking rule and any festival/event rules.]", "[Owner to describe insurance requirements…]" |
| Terms (`/terms`) | "Liability: [To be completed with counsel.]" Needs legal review |
| Privacy policy (`/privacy`) | "Contact: [Owner to add privacy contact email.]" Owner and legal review needed (CCPA/CPRA wording) |
| Rental agreement template v1 | Still a draft. It must be approved before the agreement can be signed on the live site |
| RV details | Admin → Fleet → "Details verified" (specs, sleeping capacity, amenities) |

### C. Connections and access

| Item | What I need | Where you enter secrets |
|---|---|---|
| Permanent domain | Confirm the name (`freedomonwheelsrentals.com` was the candidate; availability couldn't be checked from here) and register it yourself in Cloudflare (at-cost price, about $10.46/yr). I will not purchase it | Not a secret |
| Hosting (Google Cloud Run + Neon + Cloudflare R2) | Create the accounts and a Google Cloud project. Give me the project ID, or run the steps in `docs/CLOUD-DEPLOYMENT.md` | All app secrets go in **one Google Secret Manager secret** made from a local `cloud.env` file with `deploy/cloudrun/deploy.sh secrets cloud.env` (the file is git-ignored). Never in chat or email |
| Stripe | A Stripe account in **test mode** first: the test secret key and the webhook signing secret for `https://<domain>/api/stripe/webhook` | Put `STRIPE_SECRET_KEY` (sk_test_…) and `STRIPE_WEBHOOK_SECRET` in `cloud.env` and upload them as above. Live keys only after your separate approval; they are refused unless `ALLOW_LIVE_PAYMENTS=yes` on a live site |
| Email provider (Resend) | Domain verification (DNS records in Cloudflare) and an API key, plus 2–3 test inboxes you can read: the business inbox and a guest test address | `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM` and `OWNER_ALERT_EMAIL` in `cloud.env` |
| GitHub | An empty private repository and the GitHub connection, so the code is preserved off this machine | Handled by GitHub's own sign-in |

## 4. Photos needed
Send the original photos, as exported from your phone or camera, ideally at least 2,000 px wide. Name the files as in the photo importer section above, or just send them and I'll name them. If your Outdoorsy host dashboard offers a download of the originals, those work too.

Please confirm that you own the rights to all of these photos.

**Fortis (in this order):**
1. Exterior, front three-quarter (homepage hero).
2. Exterior, side with the slides out.
3. Living area.
4. Kitchen.
5. King bedroom.
6. Bunk or other sleeping areas.
7. Both bathrooms (main and half bath).
8. Cockpit.
9. Exterior features: awning, solar, outdoor TV.

**Winnebago Adventurer:** the same set. It will be prepared but stay unpublished until you publish it.

## 5. Go-live checklist (all must be true before you're asked for the switch-over)
1. Every decision in 3A is entered. Pricing is confirmed, policies are approved, and the terms, privacy page and agreement are approved.
2. The domain, hosting, Stripe test mode and email provider are connected.
3. On the real domain, using Stripe test cards (never a real card), these are re-run and pass:
   - a successful payment;
   - a declined payment;
   - an expired hold;
   - a duplicate webhook;
   - real delivery to the test inboxes: the owner's new-request email, and the guest's approval, payment-link and confirmation emails;
   - a check that preview accounts and test bookings are absent.
4. Production HTTPS, sitemap and canonical URLs are verified on the real domain, and owner two-step verification is turned on.
5. Then I ask you **once** to approve the cutover. Live Stripe keys need your separate, explicit go-ahead.

## 6. Rollback

| Situation | Action |
|---|---|
| Stop new bookings immediately (no deploy) | **Admin → Pricing → untick "Pricing confirmed"**. Quotes and requests close at once, and the site offers "Request a quote" instead. Existing bookings are untouched |
| Bad release | `gcloud run services update-traffic fow --to-revisions=<previous-revision>=100` (the previous revision stays deployed) |
| Take the whole site private | `deploy/cloudrun/deploy.sh lockdown` (`unlock` restores it) |
| Database | This release only **adds** columns (migration 0003), so the previous version runs unchanged on the new schema. Restore from Neon's point-in-time history or the nightly encrypted backup (`docs/CLOUD-DEPLOYMENT.md`, "Restore") |
| Email outage | Bookings keep working. The dashboard lists undelivered emails, with "Try sending again" |

## 7. Post-launch backlog (kept out of this release)
1. Final photo gallery polish: captions and a full-screen viewer.
2. Larger visual redesign beyond the homepage and listing.
3. Travel guides, blog and reviews (with permission).
4. Provider delivery and bounce tracking (Resend webhooks), to go beyond "accepted by provider".
5. A sticky phone "Check availability" bar on long pages.
6. A Stripe Tax review once your tax setup is known.
7. Winnebago publication.
8. Fixing the remaining 10 pre-existing lint warnings.
