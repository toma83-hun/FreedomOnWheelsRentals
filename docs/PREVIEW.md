# Private website preview

## Why there is no public link
A link anyone can open requires putting the website on a public server. That is a public deployment, and the assignment forbids it. This document gives you two private alternatives instead.

## 1. Watch it (no setup): the walkthrough gallery
In the review package, open `preview/index.html` in any browser. It contains:
- **4 screen recordings**: customer booking flow on desktop, owner dashboard on desktop, customer on a phone, owner on a phone.
- **48 screenshots**: 32 desktop and 16 phone.

These cover every area you asked for: homepage, fleet overview, Fortis listing, availability calendar, booking process, customer account, owner dashboard, mobile layout and installing the app.

Everything was recorded from the real, working site running in preview mode. People, bookings and payments are all TEST data, and payments are simulated.

## 2. Use it yourself (about 10 minutes, private to your computer)
1. Install **Docker Desktop** (free for small businesses; check its licence terms) and start it.
2. Unpack the source backup, open a terminal in the project folder and run:
   ```bash
   docker compose -f docker-compose.preview.yml up --build
   ```
3. When the log shows `Ready`, open **http://localhost:3000**.
4. Sign in with these test accounts:

   | Role | Email | Password |
   |------|-------|----------|
   | Owner | `owner@example.test` | `Preview-Owner-2026!` |
   | Guest | `guest@example.test` | `Preview-Guest-2026!` |

5. To see the mobile layout, open Chrome DevTools (F12), turn on the device toolbar and pick a phone.
6. To stop, press Ctrl+C. To delete the preview and its test data, run:
   ```bash
   docker compose -f docker-compose.preview.yml down -v
   ```

### How this preview stays private and safe
- It listens on `127.0.0.1` only, so it can't be reached from other devices or the internet.
- It runs with `SITE_MODE=preview`, which means every page is marked `noindex` and shows a "not yet launched" banner.
- Payments are simulated (`PAYMENTS_MODE=simulated`). Live payments cannot start: the software requires two settings the preview never sets.
- All secrets in the file are throwaway, preview-only values.
- Login works over plain http only because `ALLOW_HTTP_PREVIEW=yes` is set. The software ignores that setting in live mode.
- Owner MFA is optional in the preview, so you can explore without an authenticator app. It is required by default in production.

### Limits of the local preview
- **Install the app (PWA):** browsers allow installation only from a secure site or from `localhost` on the same computer. Chrome on that computer can install it. Phones can't, because they would need a real HTTPS address, which means deployment. The gallery shows the install page and the phone screens.
- **Email and push notifications** are not sent. Messages are recorded in Admin as "skipped".

## Verification
This exact preview stack was rebuilt from the final code and run here. The automated end-to-end suite was then run against it: **13 passed, 2 intentional skips**.

The owner MFA test cannot run against this stack. Its setup creates a special test account in the developer database, which the preview container doesn't use. That test passes against the regular server (full suite: 14 passed, 2 intentional skips; see TESTING.md).
