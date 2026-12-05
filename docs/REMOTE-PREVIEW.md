# Temporary remote preview for an external reviewer (e.g. ChatGPT)

A free, temporary, password-protected **https** address for the preview that runs on your laptop. It uses a
Cloudflare **quick tunnel**: no Cloudflare account, no domain and no cost. The address looks like
`https://some-random-words.trycloudflare.com`.

| Requirement | How it is met |
|---|---|
| Zero cost, no domain | Cloudflare quick tunnels are free and need no account. The address is a random `trycloudflare.com` name |
| Temporary https address | A new random address each start. It stops working the moment you stop the preview |
| Password-protected | Every page, picture and API needs the **preview password**, a new random one each start. Only the password page itself is open. 10 wrong attempts lock that visitor out for 10 minutes |
| Test data, simulated payments, nothing live | The same private preview as before: `SITE_MODE=preview`, `PAYMENTS_MODE=simulated`, test accounts only. Live bookings and payments cannot be switched on from it |
| No search-engine indexing | Search engines can't get past the password page. Every response also says `noindex, nofollow`, and the preview pages carry `noindex` |
| Not a permanent deployment | It runs only while your laptop is on and the preview is started. Nothing is installed on any server |
| Easy shutdown | Double-click `STOP-PREVIEW.bat` |

## Steps (Windows laptop, Docker Desktop already working)
1. Use the **latest** source zip. It contains `START-REMOTE-PREVIEW.bat`. Unzip it over or next to the old folder; your test data is kept.
2. Double-click **`START-REMOTE-PREVIEW.bat`**. Wait 1–3 minutes; the first time it also downloads Cloudflare's small tunnel program inside Docker.
3. The window shows, and **copies to your clipboard**:
   ```
   Preview address:   https://xxxx-xxxx-xxxx.trycloudflare.com
   Preview password:  k7Rm2q-Xp9tWb-4HnZs3
   Owner test login:  owner@example.test  /  Preview-Owner-2026!
   Guest test login:  guest@example.test  /  Preview-Guest-2026!
   ```
   Paste it (Ctrl+V) into your message to the reviewer. Your browser also opens the address so you can check it.
4. Keep the laptop **awake and online** during the review: in Windows *Settings → System → Power*, set sleep to "Never" for now.
5. When the review is done, double-click **`STOP-PREVIEW.bat`**. The address stops working immediately. The next start gives a new address and a new password.

While the remote preview is running, `http://localhost:3000` on your laptop also asks for the preview password.

## Suggested message to ChatGPT
> Please review this private TEST preview of my RV rental website (design, customer booking experience and owner
> dashboard). Address: … Password for the site: … Then sign in as the guest (…) to try a booking, and in a separate
> session as the owner (…) to approve it in the dashboard. Payments are simulated; nothing is real. Produce detailed,
> prioritised development assignments.

## Can ChatGPT's browser open it?
**Very likely yes, but this could not be tested from here.** The address is an ordinary public https website with a
valid Cloudflare certificate. ChatGPT's agent/browsing feature runs a browser on OpenAI's servers that opens public
websites, and nothing in this setup depends on being on your network. Two practical notes:
- ChatGPT may **pause and ask you to take over** to type passwords instead of typing them itself; that depends on OpenAI's current behaviour. If it does, type the preview password and the test login yourself in the take-over view, then hand control back.
- If ChatGPT only "reads" pages without a real browser, it cannot get past the password page. Use its agent mode, which has a real browser.

## Limits (Cloudflare's quick-tunnel rules)
- Meant for testing and development, not production: no uptime guarantee, and a limit on simultaneous requests (about 200). Fine for one reviewer.
- If your network blocks Cloudflare tunnels (some workplaces do), the start script says so after a few minutes. Home internet normally works.
- Email and push notifications are not sent in the preview, as before.

## How it was verified
Cloudflare's tunnel servers are not reachable from the development environment, so the real tunnel could not be run
there. Instead, the preview ran behind a local stand-in that behaves like the quick tunnel: https at the edge, original
host name kept, Cloudflare's forwarding headers added. Results:
- **Without the password:** pages, `robots.txt` and assets redirect to the password page on the https tunnel address. The password page is `noindex`. A wrong password gets 401.
- **With the correct password:** a secure, HttpOnly cookie is set and the visitor lands on the page originally requested.
- **On an emulated Samsung Galaxy:** password page, then the RV page, then owner sign-in and the dashboard all worked.
- **Full end-to-end suite behind the password, through the stand-in:** 13 passed, 2 skips. The MFA test can't run against the preview, as before. Offline mode also passes, because the tunnel provides https.
- **Unit tests for the gate:** 5.
- **Not run here:** the Windows start script, because there is no Windows machine. It uses standard Windows PowerShell and Docker commands.
