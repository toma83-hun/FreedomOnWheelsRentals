# Private website preview

## Why there is no public link
A link anyone can open requires putting the website on a public server. That is a public deployment, and the assignment forbids it. This document gives you two private alternatives instead.

## 1. Watch it (no setup): the walkthrough gallery
In the review package, open `preview/index.html` in any browser. It contains:
- **4 screen recordings**: customer booking flow on desktop, owner dashboard on desktop, customer on a phone, owner on a phone.
- **48 screenshots**: 32 desktop and 16 phone.

These cover every area you asked for: homepage, fleet overview, Fortis listing, availability calendar, booking process, customer account, owner dashboard, mobile layout and installing the app.

Everything was recorded from the real, working site running in preview mode. People, bookings and payments are all TEST data, and payments are simulated.

## 3. Let an outside reviewer open it (temporary, password-protected https)
See **REMOTE-PREVIEW.md**: double-click `START-REMOTE-PREVIEW.bat`, then send the address and password it shows. Stop with `STOP-PREVIEW.bat`.

## 2. Use it yourself on your Windows laptop (and your phone)
**One-time setup (about 10 minutes):**
1. Install **Docker Desktop for Windows** from docker.com. It is free for small businesses; check its licence terms. Restart if it asks, then open Docker Desktop once and wait until it says it is running.
2. Unzip `FreedomOnWheelsRentals-source-20261204.zip` somewhere easy, such as your Desktop.

**Every time:**
- **Laptop only:** double-click **`START-PREVIEW.bat`** in the unzipped folder. The first start takes several minutes while it builds; later starts take seconds. Your browser opens **http://localhost:3000** automatically.
- **Laptop + Samsung phone:** double-click **`START-PREVIEW-WITH-PHONE.bat`** instead. The window shows an address such as `http://192.168.1.23:3000`. Type it into Chrome or Samsung Internet on your phone; the phone must be on the **same home Wi-Fi**. If Windows asks about network access, allow **Private networks** only.
- **To stop:** double-click **`STOP-PREVIEW.bat`**. Your test bookings are kept for next time.

**Test logins** (also shown in the window):

| Role | Email | Password | Where |
|------|-------|----------|-------|
| Owner | `owner@example.test` | `Preview-Owner-2026!` | http://localhost:3000/admin |
| Guest | `guest@example.test` | `Preview-Guest-2026!` | http://localhost:3000/login |

**Things to try:** homepage → *Our RVs* → the Fortis listing → pick dates in the calendar → request to book as the guest. Then sign in as the owner (use a private/incognito window), approve the request in *Bookings*, and switch back to the guest to pay (simulated), upload a licence picture and sign the agreement.

To start again with fresh test data, open a terminal in the folder and run `docker compose -f docker-compose.preview.yml down -v`, then start again.

Manual alternative (any system): `docker compose -f docker-compose.preview.yml up --build`, then open http://localhost:3000.

### How this preview stays private and safe
- `START-PREVIEW.bat` listens on `127.0.0.1` only, so it can't be reached from other devices or the internet. `START-PREVIEW-WITH-PHONE.bat` also accepts devices on your local network (home Wi-Fi). Neither is reachable from the internet unless your router is set up to forward port 3000, which home routers don't do by default.
- The preview image leaves out the browser rule that forces https, so phones can load it over Wi-Fi. Real deployments keep that rule; it was checked on both images.
- It runs with `SITE_MODE=preview`, which means every page is marked `noindex` and shows a "not yet launched" banner.
- Payments are simulated (`PAYMENTS_MODE=simulated`). Live payments cannot start: the software requires two settings the preview never sets.
- All secrets in the file are throwaway, preview-only values.
- Login works over plain http only because `ALLOW_HTTP_PREVIEW=yes` is set. The software ignores that setting in live mode.
- Owner MFA is optional in the preview, so you can explore without an authenticator app. It is required by default in production.

### Limits of the local preview
- **Install the app (PWA) and offline mode:** browsers allow these only on a secure (https) site or on `localhost`. They work in Chrome on the laptop, but not on the phone over Wi-Fi. They will work on the phone once the password-protected https staging site exists.
- **Email and push notifications** are not sent. Messages are recorded in Admin as "skipped".

## Verification
**2026-12-04 (latest code, Windows launchers):** the preview was rebuilt and started exactly as the phone launcher does it. On localhost: 13 passed, 2 skips, plus the MFA test, which cannot run against the preview (see below). Over the network address a phone uses: the booking flow, access control and the console-error check all passed (6/6). Offline mode can't work over plain-http Wi-Fi, as described above. The `.bat` files themselves could not be run here because there is no Windows machine; they use only standard Windows commands.

Earlier: This exact preview stack was rebuilt from the final code and run here. The automated end-to-end suite was then run against it: **13 passed, 2 intentional skips**.

The owner MFA test cannot run against this stack. Its setup creates a special test account in the developer database, which the preview container doesn't use. That test passes against the regular server (full suite: 14 passed, 2 intentional skips; see TESTING.md).
