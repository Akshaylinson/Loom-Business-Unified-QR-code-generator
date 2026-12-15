# Loom V1 — One QR. Every connection.

**Developer:** Codeless Technologies  
**Default production origin:** `https://loom.codelessai.in`

Loom is a zero-subscription, mobile-first digital business identity, permanent QR connectivity, and direct merchant UPI platform. Each onboarded business receives one immutable UUID v4 and one permanent URL (`/b/<uuid>`) backed by static JSON in a private GitHub repository and served through Cloudflare Pages CDN.

---

## Architecture

```
Private Admin SPA (/admin/*)
   │  (HttpOnly signed cookie + CSRF + action-bound reauth)
   ▼
Cloudflare Worker (/api/v1/* via Hono)
   ├──► GitHub Private Repo (loom-drafts branch ──batch publish──► main branch)
   │                                                                   │
   │                                                                   ▼
   │                                                 Cloudflare Pages Static CDN
   │                                                 (React SPA + /businesses/<uuid>.json)
   │                                                                   ▲
   └──► Cloudflare D1 (daily_metrics only) ◄── best-effort /events ────┴── Customer Browser (/b/<uuid>)
```

- **Zero runtime dependency on GitHub or D1 for public profiles**: Customer QR scans load the static SPA and fetch only `/businesses/<uuid>.json`.
- **Zero-cost infrastructure target**: Designed for Cloudflare Pages (500 builds/month free), Cloudflare Workers (100k req/day free), and D1 (100k writes/day, 5M reads/day free). Batch publishing groups all approved drafts into a single commit and single production build.
- **Direct Merchant UPI**: Loom never handles, holds, routes, or verifies funds. Payment details require explicit merchant verification and password reauthentication before publish.

---

## Local Development Quick Start

1. **Install dependencies**
   ```bash
   npm ci
   ```
2. **Start local dev server (Express + Vite + local SQLite D1 + local `admin-data/` storage)**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
   - Sample active profiles:
     - `http://localhost:3000/b/550e8400-e29b-41d4-a716-446655440000`
     - `http://localhost:3000/b/660e8400-e29b-41d4-a716-446655440001` (White hero + Malayalam font)
   - Sample inactive tombstone:
     - `http://localhost:3000/b/770e8400-e29b-41d4-a716-446655440002`
   - Standalone QR Studio: `http://localhost:3000/qr`
   - Private Admin Console: `http://localhost:3000/admin` (if `ADMIN_PASSWORD_HASH` is unset, an inline first-run local setup screen lets you set a local password).

3. **Run checks**
   ```bash
   npm run typecheck
   npm test
   npm run validate:profiles
   npm run build
   ```

---

## API Contract (`/api/v1`)

All endpoints return `{ "data": ... }` or `{ "error": { "code", "message", "requestId", "fieldErrors?" } }`.

- `POST /api/v1/auth/login` — Authenticate configured admin and set HttpOnly signed cookie + CSRF token
- `GET /api/v1/auth/session` — Return session state and CSRF token
- `POST /api/v1/auth/logout` — Clear session cookie
- `POST /api/v1/auth/reauth` — Issue 5-minute action-bound proof for payment approvals & retirements
- `GET /api/v1/admin/overview` — Separated live vs draft counts, recent businesses, 30d analytics
- `GET /api/v1/admin/businesses` — Paginated/filtered business registry
- `POST /api/v1/admin/businesses` — Allocate immutable UUID v4 and save new draft
- `GET /api/v1/admin/businesses/:id` — Load draft, published profile, and private metadata
- `PUT /api/v1/admin/businesses/:id/draft` — Save validated draft with optimistic concurrency (`expected_revision`)
- `POST /api/v1/admin/businesses/:id/assets` — Validate PNG/WebP magic bytes & size limits, stage content-hashed asset
- `DELETE /api/v1/admin/businesses/:id/draft` — Discard draft changes safely
- `POST /api/v1/admin/businesses/:id/deactivate` — Stage minimal inactive tombstone (retains private restore snapshot)
- `POST /api/v1/admin/businesses/:id/restore` — Stage restoration from retained private config (resets payment approval)
- `DELETE /api/v1/admin/businesses/:id` — Stage permanent UUID retirement (requires reauth proof)
- `POST /api/v1/admin/businesses/:id/payment-approval` — Record verified payment fingerprint (requires reauth proof)
- `GET /api/v1/admin/drafts` — List pending drafts and publish history
- `POST /api/v1/admin/publish/validate` — Validate batch, check WCAG AA contrast & payment fingerprints, preview diff
- `POST /api/v1/admin/publish` — Commit selected drafts in one atomic production commit with idempotency key
- `GET /api/v1/admin/publish/:commit` — Poll Cloudflare Pages deployment state and live verification
- `GET /api/v1/admin/analytics/summary|businesses|businesses/:id|export` — IST-bucketed aggregates and formula-safe CSV
- `GET /api/v1/admin/settings` — Non-secret config and free-tier quota headroom
- `POST /api/v1/events` — Best-effort non-blocking public telemetry (`204 No Content`)

---

## Production Deployment Runbook (Cloudflare + GitHub)

### Publish a profile for QR scans

Commit the published JSON to `Akshaylinson/loom-data` on `main` at `public/businesses/<uuid>.json`. Include any referenced merchant images under `public/assets/businesses/<uuid>/`. In the frontend repository, open **Actions → Publish business profiles → Run workflow** on `main`. The workflow uses the existing `SYNC_PAT` secret to read the data repository and commit the public snapshot to the frontend. Cloudflare Pages deploys that commit.

Only profiles on the data repository's `main` are published. For existing Worker uploads, the publisher can recover a referenced image from `loom-drafts` when its content hash matches the published filename. After deployment, scan the business QR or open `https://loom-business-unified-qr-code-generator.pages.dev/b/<uuid>?src=qr`.

### Hosting configuration

1. **Private GitHub Repository**:
   - Create a private repository with `main` (production) and `loom-drafts` (drafts).
   - Create a fine-grained PAT scoped strictly to that repository (`Contents: Read & Write`, `Metadata: Read-only`).
2. **Cloudflare Pages**:
   - Connect the repository with build command `npm run build` and output directory `dist`.
   - Set **Production branch** to `main`. Under **Branch build controls**, **disable preview deployments** for `loom-drafts` so draft saves never trigger builds.
   - Attach custom domain `loom.codelessai.in`.
3. **Cloudflare D1**:
   ```bash
   npx wrangler d1 create loom-analytics
   # Update database_id in worker/wrangler.toml
   npx wrangler d1 migrations apply loom-analytics --remote
   ```
4. **Cloudflare Worker (`/api/*`)**:
   - Generate password hash: `npm run hash:password -- "your-strong-password"`
   - Configure secrets in `worker/`:
     ```bash
     npx wrangler secret put ADMIN_USERNAME
     npx wrangler secret put ADMIN_PASSWORD_HASH
     npx wrangler secret put SESSION_SECRET
     npx wrangler secret put GITHUB_ACCESS_TOKEN
     npx wrangler secret put GITHUB_OWNER
     npx wrangler secret put GITHUB_REPOSITORY
     npx wrangler secret put CF_ACCOUNT_ID
     npx wrangler secret put CF_PAGES_PROJECT
     npx wrangler secret put CF_API_TOKEN
     ```
   - Deploy Worker with route `loom.codelessai.in/api/*` so admin API and static site share the exact same origin.
5. **Verification & Manual Pre-Delivery Checklist**:
   - Verify `npm run check:deploy -- https://loom.codelessai.in <uuid>` succeeds.
   - Physically scan printed QR codes on both Android and iOS devices before lamination.
   - Confirm trademark/domain checks and merchant bank authorization before enabling UPI payments.

---

## Backup & Rollback

- **Backup**: Mirror the private GitHub repository securely and export D1 daily aggregates periodically via `/api/v1/admin/analytics/export`.
- **Rollback**: Use Cloudflare Pages rollback for immediate static site recovery, or create a new reviewed revert commit on `main` (never force-push destructive Git history). If payment details change on rollback, re-verify merchant approval before re-publishing.
# Loom-Business-Unified-QR-code-generator

## Loom Tap

Admin NFC Studio prepares optional NFC stickers, cards and stands for the same free business profile as a Loom QR code. See the [operator guide and physical acceptance checklist](docs/loom-tap.md) and [deployment and rollback instructions](DEPLOYMENT.md#loom-tap-release-and-rollback).
