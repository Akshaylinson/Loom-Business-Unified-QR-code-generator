# Loom — Deployment & Update Reference

This file is the single source of truth for pushing any update to production.
There are two independent deployment targets that must be kept in sync.

---

## Repositories & Services at a Glance

| What | Where |
|---|---|
| Frontend SPA + static assets | `Akshaylinson/Loom-Business-Unified-QR-code-generator` → Cloudflare Pages |
| Business profile JSON + media | `Akshaylinson/loom-data` (`main` = live, `loom-drafts` = staging) |
| API Worker | `loom-api` → `https://loom-api.tcrcodeless.workers.dev` |
| Live site | `https://loom.codelessai.in` |
| Pages CDN (direct) | `https://loom-business-unified-qr-code-generator.pages.dev` |

---

## 1. Frontend / UI Code Change

Any change to `src/`, `public/`, `index.html`, `vite.config.ts`, or any other file in the frontend repo.

```bash
# 1. Make your changes, then verify locally
npm run typecheck
npm test
npm run build

# 2. Commit and push to main
git add -A
git commit -m "feat/fix: <description>"
git push
```

Cloudflare Pages automatically detects the push to `main` and triggers a new build + deploy.
No manual action needed. Build takes ~1–2 minutes.

**To confirm deployment:**
- Go to Cloudflare Dashboard → Pages → `loom-business-unified-qr-code-generator` → Deployments
- Or watch the GitHub Actions tab for the Pages build status

---

## 2. Worker (API) Code Change

Any change inside the `worker/` directory — `worker/src/`, `worker/wrangler.toml`, etc.

```bash
cd worker

# Deploy worker to Cloudflare
npx wrangler deploy
```

This deploys `loom-api` to `https://loom-api.tcrcodeless.workers.dev`.

**Always run from the `worker/` subdirectory.** Running from the root will fail.

---

## 3. Worker Secret Change

When a secret value changes (PAT regenerated, password updated, etc.):

```bash
cd worker

# Update a single secret (prompts for value)
npx wrangler secret put GITHUB_ACCESS_TOKEN
npx wrangler secret put ADMIN_PASSWORD_HASH
npx wrangler secret put SESSION_SECRET
# ... etc

# Then redeploy the worker so it picks up the new secret
npx wrangler deploy
```

### Critical secrets and what they must contain

| Secret | Must be |
|---|---|
| `GITHUB_REPOSITORY` | `loom-data` (NOT the frontend repo name) |
| `GITHUB_OWNER` | `Akshaylinson` |
| `GITHUB_ACCESS_TOKEN` | Fine-grained PAT with `Contents: Read & Write` on `loom-data` |
| `SYNC_PAT` | **Same PAT** as `GITHUB_ACCESS_TOKEN` — set in GitHub repo secrets of the frontend repo |

> **If you regenerate the PAT**, you must update BOTH `GITHUB_ACCESS_TOKEN` (Worker secret) AND `SYNC_PAT` (GitHub Actions secret) at the same time, then redeploy the Worker.

---

## 4. Publish Business Profiles (Admin → Live)

After approving drafts in the Admin console, the publish flow is:

1. Admin console calls `POST /api/v1/admin/publish` → Worker commits approved JSONs to `loom-data/main`
2. Manually trigger the GitHub Actions workflow to sync to the frontend repo and deploy to Pages:

```
GitHub → Loom-Business-Unified-QR-code-generator → Actions
→ "Publish business profiles" → Run workflow → Branch: main → Run workflow
```

Or via CLI:
```bash
gh workflow run publish-profiles.yml --repo Akshaylinson/Loom-Business-Unified-QR-code-generator
```

Cloudflare Pages deploys automatically once the workflow commits the updated profile JSONs.

---

## 5. Generate a New Admin Password Hash

```bash
# From the project root
npm run hash:password -- "your-new-strong-password"

# Then update the Worker secret
cd worker
npx wrangler secret put ADMIN_PASSWORD_HASH
# paste the hash output when prompted
npx wrangler deploy
```

---

## 6. D1 Database Migrations

```bash
cd worker

# Apply new migrations to production D1
npx wrangler d1 migrations apply loom-analytics --remote
```

---

## 7. Verify a Live Profile After Deployment

```bash
# Replace <uuid> with the actual business UUID
npm run check:deploy -- https://loom.codelessai.in <uuid>
```

Also physically scan the printed QR on Android and iOS before lamination.

---

## Common Mistakes to Avoid

- **Never** set `GITHUB_REPOSITORY` to the frontend repo name — it must always be `loom-data`
- **Never** push directly to `loom-data/main` manually for profile changes — always go through the Admin console publish flow
- **Never** force-push or rewrite Git history on `main` in either repo
- **Always** redeploy the Worker after any secret change — secrets are baked in at deploy time
- **Always** update `SYNC_PAT` (GitHub Actions secret) whenever `GITHUB_ACCESS_TOKEN` (Worker secret) is regenerated — they must be the same token

---

## Quick Reference — Most Common Operations

| Task | Command / Action |
|---|---|
| UI change → production | `git push` (Pages auto-deploys) |
| Worker code change | `cd worker && npx wrangler deploy` |
| Update a Worker secret | `cd worker && npx wrangler secret put <NAME> && npx wrangler deploy` |
| Publish approved profiles | Trigger `publish-profiles.yml` workflow on GitHub Actions |
| New admin password | `npm run hash:password -- "pw"` → update `ADMIN_PASSWORD_HASH` secret → redeploy Worker |
| Check live profile | `npm run check:deploy -- https://loom.codelessai.in <uuid>` |
