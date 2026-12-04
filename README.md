# FreedomOnWheels Rentals: direct booking platform

Owner-operated RV rental website, booking engine and owner dashboard for FreedomOnWheels Rentals Corp. (San Marcos, CA).
**Status: private preview.** Test data only; live bookings and payments are disabled. See [docs/STATUS.md](docs/STATUS.md).

## Quick start (development)
Requires Node 22 and PostgreSQL 16.
```bash
npm ci
cp .env.example .env.local            # set DATABASE_URL and APP_SECRET; keep SITE_MODE=preview, PAYMENTS_MODE=simulated
npm run db:migrate && npm run db:seed # seeds TEST accounts (printed) and draft fleet data
npm run dev                           # http://localhost:3000  ·  owner dashboard at /admin
```

## Tests
```bash
npm test            # unit + integration (integration needs a database whose name ends in _test, see vitest.config.mts)
npm run build && npm start &  npm run test:e2e   # Playwright end-to-end (desktop + emulated phone)
```

## Documentation
| Doc | Contents |
|-----|----------|
| [docs/REPORT.md](docs/REPORT.md) | Final handoff report (for independent review) |
| [docs/STATUS.md](docs/STATUS.md) | Feature-by-feature status |
| [docs/OWNER-INPUTS.md](docs/OWNER-INPUTS.md) | Everything the owner must provide or approve |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Hosting, first deploy, cron, backups, rollback, launch sequence |
| [docs/SECURITY.md](docs/SECURITY.md) | Security and privacy design |
| [docs/TESTING.md](docs/TESTING.md) | Automated vs simulated vs real-device evidence |
| [docs/SEO.md](docs/SEO.md) | Organic, local and AI-search plan + launch checklist |
| [docs/CONTENT-ROADMAP.md](docs/CONTENT-ROADMAP.md) | Content plan |
| [docs/COSTS.md](docs/COSTS.md) | Recurring cost estimate |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture decisions |
| [docs/OWNER-CHECKLIST.md](docs/OWNER-CHECKLIST.md) | **Plain-English list of every owner decision** (suggested defaults marked NOT APPROVED) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the system fits together |
| [docs/database-schema.sql](docs/database-schema.sql) | Full database schema (generated) |
| [docs/ORGANIC-MARKETING.md](docs/ORGANIC-MARKETING.md) | What is really implemented for organic search, local, AI search, tracking; prioritised plan |
| [docs/HOSTING.md](docs/HOSTING.md) | Hosting comparison and recommendation (nothing purchased) |
| [docs/PREVIEW.md](docs/PREVIEW.md) | Private local preview and walkthrough gallery |
| [docs/GITHUB-SETUP.md](docs/GITHUB-SETUP.md) | Putting the code on GitHub; backups |

## Project layout
`src/app/(site)` public site · `src/app/(auth)` sign-in/MFA · `src/app/admin` owner dashboard · `src/app/api` route handlers ·
`src/lib` domain logic (pricing, booking, payments, agreements, notifications, security) · `db/migrations` SQL · `scripts` seed/migrate/backup ·
`tests` unit, integration, e2e · `deploy` Caddy + cron.
