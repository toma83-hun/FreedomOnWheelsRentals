# Putting the code on GitHub (owner steps)

**Status:** the code has **not** been pushed yet. This work session has no authorised GitHub access: no GitHub account is connected, and the command-line token present was invalid.

## Option A: let Claude push it (about 3 minutes of your time)
1. Sign in at github.com → **New repository** → name `FreedomOnWheelsRentals` → **Private** → leave "Add a README" **unticked** → Create.
2. In claude.ai go to **Settings → Connectors → GitHub**, connect your GitHub account, and install the Claude GitHub App with access to **only** the `FreedomOnWheelsRentals` repository. Do not grant it the trading project.
3. Tell Claude "GitHub is connected". Claude attaches the repository and pushes all commits.

If this session can't attach the repository after step 2, use Option B with the backup file.

## Option B: push it yourself from your computer
Needs Git installed. Download `FreedomOnWheelsRentals-YYYYMMDD.bundle` (in the review delivery), then:
```bash
git clone FreedomOnWheelsRentals-YYYYMMDD.bundle FreedomOnWheelsRentals
cd FreedomOnWheelsRentals
git remote set-url origin https://github.com/<your-username>/FreedomOnWheelsRentals.git
git push -u origin --all && git push origin --tags
```

## Backups provided
| File | What it is | How to restore |
|------|-----------|----------------|
| `FreedomOnWheelsRentals-YYYYMMDD.bundle` | The complete Git repository with every commit, in one file | `git clone <file>.bundle FreedomOnWheelsRentals` |
| `FreedomOnWheelsRentals-source-YYYYMMDD.zip` | The project folder, including the hidden `.git` history | Unzip |
| `SHA256SUMS.txt` | Fingerprints to confirm the files arrived intact | `shasum -a 256 -c SHA256SUMS.txt` |

These backups were tested when first made: a fresh copy restored from the bundle installed cleanly and passed the automated tests and the type check. The bundle is regenerated at every final commit.

## What is NOT in the repository (by design)
- Secret settings (`.env.local`, `.env.production`). Only `.env.example` with placeholders is included.
- Uploaded files (`storage/`), database contents, backups, `node_modules`.

The full commit history was scanned again on 2026-12-05 (Stripe, webhook, email-API and private-key patterns, and any committed `.env`, `.pem` or `.key` file). No API keys, tokens, private keys, passwords or real customer data were found. The only accounts in the code are clearly fake test accounts (`@example.test`), which the software refuses to create in production.

**Important:** this cloud workspace is temporary. Please download the two backup files now, even before setting up GitHub.
