# LOOM V1 — Master build prompt and technical specification

**Product:** Loom — One QR. Every connection.  
**Developer:** Codeless Technologies  
**Proposed production origin:** `https://loom.codelessai.in`  
**Delivery:** production-ready, mobile-first web application and private administration console  
**Business model:** free digital business identity and customer acquisition service; no subscription or transaction commission.

## 1. Instructions to the implementation agent

Build the complete repository described in this document, not just a mockup or a plan. Inspect the existing repository first, preserve useful work, and implement in the ordered milestones below. Make reasonable defaults configurable; never invent production credentials, merchant payment information or real analytics. Use TypeScript strict mode, lock dependencies, write migrations, automated tests, deployment instructions and an `.env.example` containing placeholders only. Run lint, typecheck, unit, integration and browser tests; report actual results and unresolved blockers. No fake success states, placeholder buttons, simulated persistence in production, or unfinished core features. Local development may use explicitly labelled fixtures and mocked external APIs. Prefer small, understandable modules over speculative complexity.

### Non-negotiable scope

- One reusable public website template, one immutable UUID per business or branch, one permanent URL and QR code per profile.
- Individual JSON business files in a private GitHub repository are the authoritative business configuration. No Google Sheets, Apps Script, Firebase, primary business database, paid QR API or AI API.
- Cloudflare Pages serves the static frontend and published JSON through its CDN. Cloudflare Worker provides private administration, GitHub writes and optional non-blocking analytics. D1 stores analytics only, plus analytics abuse-control data if necessary; never business profiles or administrator accounts.
- Private single-administrator dashboard: create, read, edit, deactivate/delete, restore, manage links, customize themes, generate QR, preview, save drafts, batch publish, inspect deployment state and analytics.
- Public profiles require no login. Businesses do not receive self-service accounts in V1. All profile changes are managed by Codeless.
- Public profile background remains white; only the business hero card is themed. No Loom header, ad banner, watermark or marketing interruption on public profiles. Footer only: `Loom — Developed by Codeless Technologies`.
- Direct verified merchant UPI payments; Loom never receives, routes through its own account, holds or settles funds and cannot verify transaction success.
- Aim for zero additional infrastructure charges within free quotas; no claim of unlimited capacity or free physical printing. Existing domain renewals and provider terms remain applicable.

## 2. System architecture

```mermaid
flowchart TD
 A[Private admin SPA] --> W[Cloudflare Worker API]
 W --> G[GitHub private repository: drafts and production]
 G --> P[Cloudflare Pages production deployment]
 P --> C[Customer browser: static React and JSON]
 Q[Printed permanent QR] --> C
 C -. best effort analytics .-> W
 W --> D[(D1 analytics only)]
 C --> U[Merchant UPI app or payment link]
 C --> L[External social and business links]
```

Customer requests must not invoke GitHub API, Worker SSR or D1 for profile rendering. Browser loads the SPA and only the relevant JSON, then renders locally. A telemetry failure never blocks profile loading, external navigation or payment. Keep admin API same-origin via a Worker route restricted to `/api/*` on the chosen custom domain (or use a separately configured API origin with exact CORS allowlist and secure cookie strategy). Do not route all static traffic through a Worker. Document and test the actual Cloudflare routing configuration, including production custom domain DNS and SPA deep links.

### Technology stack

React, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, Zod, `qrcode` (or an equivalent audited open-source QR encoder), Recharts, Hono, Cloudflare Workers, Cloudflare D1, Wrangler, GitHub REST/Git Data API, Vitest, Playwright, ESLint and Prettier. Use a supported Node LTS version and pin versions. Use npm workspaces. Docker Compose optional for convenience only; no production server. Self-host licensed WOFF2 fonts, include license files. Avoid unnecessary UI libraries, third-party trackers and large assets.

## 3. Repository layout

```text
loom/
  apps/
    web/
      public/
        businesses/<uuid>.json
        assets/businesses/<uuid>/<content-hash>.webp
        assets/fonts/
        _redirects
        _headers
        robots.txt
      src/
        routes/{Landing,BusinessProfile,Unavailable,NotFound}.tsx
        admin/{Login,Overview,BusinessList,BusinessEditor,PublishQueue,Analytics,QRGenerator,Settings}.tsx
        components/{BusinessHero,QuickActions,LinkList,PaymentCard,Footer,ThemePreview,QRPreview,ErrorBoundary}.tsx
        services/{api,profiles,telemetry}.ts
        utils/{qr,upi,vcard,theme,urls}.ts
      vite.config.ts
    worker/
      src/{index,auth,github,businesses,publish,analytics,validation,rateLimit}.ts
      migrations/0001_analytics.sql
      wrangler.toml
  packages/shared/src/{schemas,types,constants}.ts
  scripts/{validate-profiles,check-deploy,seed-demo}.ts
  tests/{unit,integration,e2e}/
  .github/workflows/ci.yml
  .gitignore
  .env.example
  package.json
  package-lock.json
  README.md
  SECURITY.md
  LOOM_ARCHITECTURE.md
```

Physical paths may be adjusted consistently. Vite copies public assets as-is to `dist`. Never put private admin metadata into `public/`. Maintain a private `admin-data/` directory outside the public output for internal owner contact, payment approval, draft metadata and notes if needed; omit it from frontend bundles, static output and public API responses. No passwords, tokens or session signing keys in repository files. The public JSON is intentionally public even when source repository is private. Do not publish sensitive personal information. No public business index by default; admin lists via authorized GitHub API. Avoid bundling/importing every business JSON at compile time.

## 4. Data model and validation

Generate UUID v4 using `crypto.randomUUID()` server-side. Lowercase canonical UUID. Never recycle an ID; maintain tombstones for retired profiles. A branch can have its own UUID even if its parent organization is the same. The name, theme, and links can change without changing the permanent ID. Schema version starts at 1. Use shared Zod schemas on admin client, Worker, CI and public renderer. Reject unknown or invalid input rather than silently publishing it.

Example public file `apps/web/public/businesses/550e8400-e29b-41d4-a716-446655440000.json` (fictional example; replace with approved data):

```json
{
  "schema_version": 1,
  "business_id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "active",
  "business_name": "Example Furniture Store",
  "category": "Furniture Store",
  "tagline": "Furniture for every home",
  "description": "Discover our collections.",
  "logo_url": null,
  "contact": {
    "phone": null,
    "email": null,
    "whatsapp": null,
    "address": "Kerala, India",
    "location_url": null,
    "opening_hours": null
  },
  "theme": {
    "background_color": "#174936",
    "font_color": "#FFFFFF",
    "font_family": "Poppins"
  },
  "links": [
    {"id":"12f4f8dd-2b8d-4dac-a9cc-9b9e1a1b6f01","type":"website","label":"Explore our website","description":null,"url":"https://example.com","order":0,"enabled":true}
  ],
  "payment": {
    "enabled": false,
    "upi_id": null,
    "payee_name": null,
    "qr_image_url": null,
    "payment_url": null
  },
  "created_at": "2026-12-10T00:00:00Z",
  "updated_at": "2026-12-10T00:00:00Z"
}
```

Rules: required UUID, name (1–100 chars), status (`active`, `inactive`, `retired`), version, theme and timestamps; optional fields nullable. Category/tagline <=100 chars; description <=500; address <=300; hours <=200. Links array default empty; configurable V1 limit 50 per profile, unique immutable link IDs, order nonnegative integer, stable sorted order, label <=80, description <=120. URL <=2048 chars; allow HTTPS only for external web links, with explicitly constructed `tel:`, `mailto:` and UPI intent actions from validated fields, not arbitrary input protocols. Validate email, E.164 phone/WhatsApp, hex RGB colors, font enum, UPI VPA syntax (syntax does not prove ownership). Disallow javascript/data URLs, credentials in URLs, control characters and path traversal. Render text as text, never `dangerouslySetInnerHTML`. Enforce JSON size e.g. 64 KiB and request size limits. Payment disabled by default. Inactive or retired public output contains only minimal tombstone metadata; do not ship prior payment/contact information for retired profiles. CI ensures filenames match IDs, schema validity, referenced local assets exist and private paths are not in dist.

Supported link types: Instagram, Facebook, WhatsApp, Google Reviews, Google Maps, website, YouTube, LinkedIn, X, Telegram, phone, email, digital menu, catalogue, booking, custom. Canonical type enum in shared package; custom link uses generic icon; contact-derived quick actions avoid redundant rendering when sensible. Links may be added, edited, disabled/enabled, deleted, reordered via accessible controls and optional drag/drop. No empty links displayed.

Private admin metadata: business UUID, owner name/contact (only if necessary and consented), onboarding date, internal notes, QR delivered flag, verification record, approval timestamp and verified payment fingerprint, draft status, last published commit/deployment. Store separately under `admin-data/` (never in dist). Avoid unnecessary personal information; explain Git history retention and restrict repository access.

## 5. Public routes and behavior

- `/` optional small product landing page with purpose, contact/onboarding instructions and standalone QR generator link; no public directory unless expressly enabled later.
- `/b/:uuid` permanent business profile route; validate UUID before fetch; load `/businesses/<uuid>.json` using same origin. Reject non-JSON/invalid content; handle SPA fallback HTML returned for absent JSON. Abort stale requests when route changes. Distinguish unavailable, not found, offline/network errors; no old business details flash during transitions. Use bounded fetch timeout and retry button. Do not expose stack traces.
- `/qr` standalone browser-only QR generator (public, no login). `/privacy` concise accurate privacy notice; `/report` or configurable abuse contact. `/admin/*` private admin SPA shell; authorization enforced by API, not route guards alone.
- Configure SPA routing on Pages; static JSON/assets must resolve before navigation fallback; direct refresh and deep links tested. Unknown business should show a helpful error even if SPA HTTP response is 200. Noindex business pages by default to reduce unintended discovery (not access control); admin paths noindex; use suitable headers/meta. Set document title and description after load; dynamic social share preview metadata is not guaranteed for SPA crawlers; do not promise it in V1.
- QR canonical destination: `https://loom.codelessai.in/b/<uuid>?src=qr`. Plain copy/share URL omits source parameter. Accept only recognized attribution values, never trust them as proof of physical scan. Canonical domain configurable in build environment and admin; never generate production QR from localhost or preview URLs by default. Display warning if origin is not production.
- Footer branding only on public profile. No registration, consent wall or interstitial that interferes with core functionality. Privacy link and abuse contact may sit in footer.

## 6. Public UI specification

Mobile-first (320px and up); white page, centered content max-width ~560px desktop, comfortable spacing, readable typography and 44px minimum touch targets. Desktop remains same responsive card layout, not a stretched desktop dashboard. Avoid horizontal overflow. Use semantic landmarks, real links, keyboard focus and reduced-motion support. No unnecessary animation; 3D effect is CSS shadow and subtle border, not WebGL.

Hero card: full width within content container, 20–24px radius, subtle layered shadow, optional logo, category, business name, tagline/description, location, phone, optional hours, share action. Theme applies only to hero. Background and text colors independently configurable including white background with dark font; automatic contrast warning and block publish if essential text contrast below WCAG AA 4.5:1 (use same criterion for all hero text for simplicity). Provide color picker and hex input, reset and presets. Font allowlist: Inter, Poppins, Montserrat, Playfair Display, Roboto, Plus Jakarta Sans, Noto Sans Malayalam; use licensed self-hosted subsets, lazy load chosen family and fallback for Malayalam/English. No arbitrary remote CSS/fonts. All remaining page white with neutral text and platform icons. White cards on white background need border/shadow.

Sections in order: hero; quick actions (call, WhatsApp, directions, share, save contact); connection links; explore/menu/catalogue/booking as applicable; reviews; payment; optional business information (address/hours/email if not already shown); footer. Hide absent sections. Each link has recognizable icon, label, optional description and affordance; navigate directly with safe rel attributes for new tabs. Use native share API where supported, otherwise copy canonical URL. Download `.vcf` using validated and escaped vCard fields; omit missing fields; test Unicode/Malayalam. No claims that a click guarantees a phone call, review, booking or sale.

## 7. Payments — direct merchant UPI

Payment section visible only when enabled and verified. Show merchant payee name and UPI ID, optional amount input, Pay with UPI, copy UPI ID, merchant-issued QR modal and optional verified HTTPS payment link. On desktop prefer QR/copy fallback; on mobile trigger `upi://pay` only on explicit user gesture. Example URI: `upi://pay?pa=merchant%40bank&pn=Example%20Store&cu=INR&am=100.00` (placeholder, not live). Construct using URL encoding; allow optional amount, positive INR to two decimals, reject malformed values, reasonable configurable cap. Use merchant/provider-approved intent parameters; some apps/devices reject generic intents, so test and always provide fallback. Do not imply universal compatibility. A merchant-issued QR may be static or amount-specific; accept only reusable verified merchant QR for ongoing display. Do not generate an unverified payment QR for published businesses. If showing a generic QR utility UPI output, label it unverified and require user to verify recipient before use.

Admin records explicit merchant authorization and verifies recipient details through merchant's bank/app or approved merchant documentation; require reapproval whenever any payment destination, payee or QR asset changes. Fingerprint normalized payment destination + QR content hash + payee + payment URL; publish rejects enabled payment without matching current approval. Confirm that uploaded QR points to approved merchant where technically decodable; otherwise require manual review and record it. Never request UPI PIN, OTP, bank password or card information. Never collect payment amount in telemetry. No transaction success UI, receipts, settlement, commissions, order reconciliation or payment gateway in V1. Display `Complete payment in your UPI app. Confirm receipt with the business.` QR printed by Loom opens website, not directly a payment scanner; use phone camera. Do not tell users a payment button click means payment succeeded.

## 8. QR generation and downloads

Use local JS encoder; no AI, external QR API or server calls to generate. Business QR auto-populates permanent production URL, regenerates identically in destination after profile changes, supports copy URL, preview, PNG (default 1024px), SVG, resolution choices, foreground/background, error correction M/Q/H, quiet zone >=4 modules. Optional center logo only with H correction, small conservative overlay and mandatory scan test; avoid disrupting finder patterns. Validate contrast, warn against inverted/low contrast, preserve pixel sharpness. Provide standard black-white default. Render print-ready layouts for counter sign (A6/A5), visiting card and shop sticker, including business name, QR, `Scan to connect & pay` only if payment enabled, otherwise `Scan to connect`, and small fallback URL or ID as appropriate. Export printable HTML/CSS with exact print dimensions and browser Print/Save PDF, or local PDF export if reliable; no paid service. Test real scans on Android/iOS before physical delivery; physical printing and lamination not free. No QR image storage required.

Standalone generator supports HTTPS URL, plain text, Wi-Fi (escape reserved characters; warn credentials are encoded visibly), telephone, email, WhatsApp, vCard and optional UPI utility. Validate input, show exact encoded payload, generate PNG/SVG, colors and logo as above. Local-only inputs, never send payloads to analytics or server. No watermark. Tests decode generated codes and compare exact payload. No permanent redirect service for arbitrary static QRs.

## 9. Admin dashboard and authentication

Use desktop sidebar and responsive mobile drawer; neutral white/charcoal interface, accessible forms, loading/empty/error states, actionable toast notifications and confirmation dialogs for destructive or payment-sensitive changes. Navigation: Overview, Businesses, Add Business, Drafts & Publishing, QR Generator, Analytics, Settings, Logout. No public signup, password recovery email, user database or business login. One configured admin, extensible later.

Server-side env secrets: `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `GITHUB_ACCESS_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPOSITORY`, `PRODUCTION_BRANCH`, `DRAFT_BRANCH`, `PUBLIC_ORIGIN`, `CF_ACCOUNT_ID`, `CF_PAGES_PROJECT`, `CF_API_TOKEN` (deployment status read only), `ANALYTICS_ENABLED`. Non-secret config in Wrangler; real tokens via Wrangler secret commands. Provide documented offline password hash generator using a Workers-compatible password KDF (e.g. PBKDF2-HMAC-SHA256 with reviewed work factor and random salt; benchmark within runtime CPU limits). Use constant-time comparison, generic login errors, login rate limits via suitable Cloudflare rate limiting or equivalent durable mechanism. Never use browser localStorage for password, token or session; no client-side hard-coded credentials. Signed expiring session cookie, HttpOnly, Secure, SameSite=Strict or Lax with CSRF defense, scoped appropriately, short lifetime (e.g. 8 hours), rotate secret to revoke all sessions. Logout clears cookie; document that stateless sessions cannot be individually revoked server-side without a revocation store. Reauthenticate for sensitive payment approvals and destructive publication; implement short-lived signed proof bound to action. Protect mutation endpoints using exact Origin check plus CSRF token, require JSON content type, reject cross-origin requests, verify session on every private endpoint. Cloudflare Access is an optional additional protection, not a required dependency. No secrets in logs, URLs, git commits or browser bundles.

### Overview and business management

Show total registered, published active, inactive, retired, pending drafts, failed/pending deployments, recent registrations, traffic and interactions for selected date range. Never mix draft counts with published counts; labels explicit. Business list searchable by UUID/name/category/status; sort, pagination, empty state; preview draft and live profile, copy UUID/URL, edit, generate QR, deactivate, restore, retire, inspect publish state. Count businesses by authoritative GitHub listing or generated private manifest, not public analytics. Handle pagination/tree truncation and GitHub rate limits; cache authorized list briefly with invalidation on changes. Do not expose private metadata in public endpoints.

Editor tabs: Identity, Contact, Links, Theme, Payment, Internal Notes, Preview. Form autosave only in browser memory or explicitly saved server-side draft; avoid storing sensitive payment/owner data in persistent browser storage. Show dirty state and warn on navigation. Logo upload: decode and re-encode to WebP/PNG, strip metadata, resize to <=512px, limit source and resulting byte sizes (e.g. 2MB input, 200KB logo), reject SVG/HTML and untrusted formats. Merchant QR image preserve scan fidelity, lossless PNG preferred, suitable resolution, limit ~500KB, decode/test before publication. Assets use UUID and content-hash names. Prefer managed local static assets over remote hotlinks; if external images supported, HTTPS allowlist and privacy warnings, no server-side fetching arbitrary URLs. No image hosting service required. Remove stale assets only after checking references; Git history remains. Preview via same public renderer in isolated component, no telemetry or real payment launch in admin preview. Form validation inline and server-side; include error summary. New draft gets permanent UUID immediately, but QR delivery blocked until live verification; draft QR may be previewed clearly labelled unpublished.

## 10. Drafts and publishing — critical workflow

Use Git branches, not a database, for durable drafts. `main` (or configurable production branch) is deployed by Cloudflare Pages. `loom-drafts` is never automatically deployed; configure Pages branch controls to disable preview builds for it and verify. All admin draft CRUD writes target draft branch only. Keep draft branch as staging snapshot, synchronize with production code changes using documented conflict-safe process. Alternative implementation may use a separate private draft directory/branch and explicitly promote selected file changes; must preserve same guarantees. Do not publish draft-only or unapproved data. Avoid storing private owner metadata in public assets.

Recommended algorithm: maintain per-business private draft metadata including baseline production blob SHA, intended action and revision. Save draft JSON and assets plus metadata atomically using Git Data API tree/commit/ref update; non-force ref update, retry bounded on ref conflict after reread, reject stale editor revisions with 409 and offer reload/compare. Use optimistic concurrency; do not overwrite somebody else's changes. Serialize operations logically or rely on conditional Git ref updates. New business must check ID collision; tombstone IDs never reused. Draft branch edits do not trigger builds. Discard draft restores production version or removes unpublished draft while reserving its ID. Draft preview retrieved from authenticated API, not publicly hosted.

Publish selected or all approved drafts: show diff, affected businesses, validation errors, verified payment status, estimated build use and explicit confirmation. Read latest production head and draft revisions; compare baseline hashes; if production differs, stop and resolve conflict. Create a Git tree based on latest production tree containing only approved business JSON, assets, tombstones and allowed private metadata; create one commit and update production ref without force. All selected changes go into one atomic commit, therefore normally one production build. Preserve concurrent application code updates; never merge entire stale draft branch blindly. Record publish commit SHA and selected draft revisions; prevent duplicate publish on retries with idempotency key/commit metadata and reconciliation. Do not clear draft changes that were edited after publishing started. Reconcile drafts to new baseline after commit. Handle API partial failures, stale refs, missing assets, timeouts, token expiration and deployment failures. No destructive rollback of Git history; use a new reviewed revert commit or Pages rollback for emergency, then reconcile desired repo state. Payment rollback requires re-verification if recipient changes.

Publishing state machine: `draft` → `validating` → `committed` → `deploying` → `live`; failure states `validation_failed`, `commit_failed`, `deployment_failed`, `verification_failed`; maintain published and pending revisions separately. Git commit success is not live success. Poll Pages deployment API on explicit dashboard activity with backoff and bounded intervals; match production environment and commit SHA. Verify canonical public JSON over HTTPS after successful deploy (check business ID, revision/hash or timestamp; bypass stale cache when checking). Mark live only after verification, QR ready only for active live profiles. If deploy fails retain prior live version, show logs link and retry/redeploy controls. Do not generate repeated commits merely to poll status. Track production builds and preview builds where provider data is available; if unavailable label local estimate, not official usage. Reserve quota for code deployments and retries. Provide manual publish rather than daily scheduled builds; zero edits means zero data builds. Optional batch default: select all ready drafts and publish once. No deployment per QR scan, link click, login, analytics event, QR download or draft save.

Deletion semantics: deactivate publishes minimal inactive tombstone; QR opens friendly unavailable page; restore from retained private approved config or draft with payment reapproval; retire permanently reserves UUID and removes public data in next deployment. Explain CDN caches, previous deployments and Git history may retain old information; do not promise irreversible erasure. Restrict access to old deployments if feasible; document separate sensitive-data removal procedure if needed.

## 11. Worker API contract

All endpoints under `/api/v1`; use JSON envelope `{data: ...}` or `{error:{code,message,requestId,fieldErrors?}}`, standard status codes 400/401/403/404/409/413/422/429/502/503. Validate all path IDs, bodies, filters and dates. No raw upstream response leakage. Private responses `Cache-Control: no-store`. Use request IDs and redacted logs. Public profile fetching is NOT an API endpoint.

| Method | Endpoint | Behavior |
|---|---|---|
| POST | /auth/login | Verify configured admin; set session and CSRF mechanism |
| GET | /auth/session | Return authenticated state, expiration and CSRF information |
| POST | /auth/logout | Clear session cookie |
| POST | /auth/reauth | Short-lived proof for sensitive operation |
| GET | /admin/overview | Counts, pending status, analytics summary |
| GET | /admin/businesses | Paginated authorized list, q/status/sort filters |
| POST | /admin/businesses | Allocate UUID and save new draft |
| GET | /admin/businesses/:id | Published/draft data and revision metadata |
| PUT | /admin/businesses/:id/draft | Replace validated draft with expected revision |
| POST | /admin/businesses/:id/assets | Validate and stage image, return staged reference |
| DELETE | /admin/businesses/:id/draft | Discard changes safely |
| POST | /admin/businesses/:id/deactivate | Stage inactive tombstone |
| POST | /admin/businesses/:id/restore | Stage restoration |
| DELETE | /admin/businesses/:id | Stage retirement, explicit confirmation |
| POST | /admin/businesses/:id/payment-approval | Record verified payment fingerprint, reauth |
| GET | /admin/drafts | List pending changes and validation status |
| POST | /admin/publish/validate | Validate batch and preview diff |
| POST | /admin/publish | Commit selected revisions with idempotency key |
| GET | /admin/publish/:commit | Deployment and live verification state |
| GET | /admin/analytics/summary | Aggregate metrics over date range |
| GET | /admin/analytics/businesses | Per-business results, sorted/paginated |
| GET | /admin/analytics/businesses/:id | Time series and link/action breakdown |
| GET | /admin/analytics/export | CSV aggregates, formula injection safe |
| GET | /admin/settings | Non-secret config, quota estimates and health |
| POST | /events | Public best-effort telemetry, no private output |

Exact request schemas must be exported in shared package and documented in README or OpenAPI. Publish request contains selected UUIDs with expected draft revisions, idempotency key and optional reauth proof. Analytics filters include from/to (ISO dates), timezone fixed Asia/Kolkata for display and daily buckets (document), business ID, event type; limit range e.g. 90 days per request. QR generation, links editing inside JSON and theme preview do not require separate network endpoints. Use GitHub fine-grained token scoped to one repo, minimal Contents read/write and necessary metadata access; no broad admin privileges. Cloudflare token scoped to project/account read permissions necessary for deployment polling. Handle GitHub rate limits and retry-after; use ETags for read caching where appropriate. No frontend calls directly to GitHub write API.

## 12. Analytics — privacy-preserving, independent of core product

D1 only for analytics. Capture profile visits, QR-attributed visits, link clicks by stable ID/type, call/WhatsApp/email/directions clicks, review clicks, website/menu/catalogue/booking actions, share/copy/save-contact, UPI intent attempts, merchant QR reveal, UPI ID copy, external payment link clicks. No exact physical scans, unique people or successful payments claims. QR-attributed visit means a loaded URL with `src=qr`; copied QR URLs can inflate counts. One visit per successful profile render per navigation; refresh can count again. No analytics for preview, admin or standalone QR payload. No amount, customer identity, IP persistence, precise location, fingerprint, external destination URL, raw query string, payment ID or personal identifiers in D1. Honor applicable privacy/consent requirements and Global Privacy Control/DNT as conservative defaults; analytics can be disabled globally and per business if added as optional config. Provide privacy notice and opt-out. Do not use third-party trackers or cookies for analytics.

Client event payload: `{businessId, eventType, linkId?, linkType?, source?, eventId}` with UUID eventId for retry deduplication if implemented. Timestamp assigned on server; accept allowlisted types/source only. Collect asynchronously with sendBeacon or fetch keepalive; never await before navigation/payment, never show error to customer. Cap payload and event rate, reject unknown UUIDs and link IDs using a cached published manifest or cached public profile lookup on Worker (fixed trusted origin and strict UUID only, no arbitrary fetch); do not fetch GitHub per event. Keep cache bounded and invalidate/expire after publishes; if validation cannot be performed, drop event rather than block page. Origin checks and rate controls reduce abuse but do not prove authenticity; state counts are approximate and may include bots or missed visits. Use Cloudflare-native rate limiting where available, avoid spending excessive D1 writes on rejected requests. Sampling or disabling analytics under pressure acceptable; mark dashboard coverage accurately.

Recommended D1 migration (adjust to implementation):

```sql
CREATE TABLE daily_metrics (
  day TEXT NOT NULL,
  business_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(day, business_id, event_type, dimension)
);
CREATE INDEX metrics_business_day ON daily_metrics(business_id, day);
```

Use atomic parameterized UPSERT increment; dimension is validated link ID or small allowlisted source/type, not arbitrary user data. If deduplication required, add short-lived event receipt table with unique ID and transaction/batch semantics and account for extra writes. Simpler V1 may avoid retries and accept approximate metrics. Keep one event write where practical. Count page views and QR-attributed views in one dimensioned record and derive total rather than two increments. Store UTC server timestamp for diagnostics only if necessary; day buckets consistent Asia/Kolkata. Retention default 365 days aggregates, scheduled cleanup optionally weekly with bounded batches; avoid raw event log. Index queries and use parameterized SQL; no unbounded full-table scans. If D1 unavailable return 204/appropriate controlled response without breaking profile.

Dashboard: date presets today, 7/30/90 days, custom range; global totals, active businesses, recent activity, daily line chart, top businesses, interaction type bars, per-business drilldown, link-level breakdown, QR attribution share, payment initiation attempts. Show engagement as interactions / profile visits (can exceed 100%; do not call it conversion rate), zero denominator as N/A. Distinguish unique users (not tracked), verified payments (not tracked), revenue (not tracked). Link click labels from current config, retain deleted link ID fallback. CSV export aggregate data only and escape cells beginning with formula characters. Loading/empty/error states, explicit date range and timezone, no hardcoded charts in production.

## 13. Infrastructure and cost management

Planning assumptions from agreed design (verify current official quotas before deploying): Pages static requests free, 500 builds/month, 20,000 files/site on free tier; Workers 100,000 requests/day; D1 5 million rows read/day, 100,000 rows written/day, storage limits apply. GitHub API limits, repository size, asset sizes, Cloudflare build limits and current pricing/policies apply. Do not enable paid plans automatically. Build count = published batches + code builds + retries + any preview builds. Example 16 businesses/day with zero edits and one deployment per business over 30 days = 480 builds before code/retries; one batch/day = about 30 builds. No changes and no code deploys = no new builds. Batch by default, reserve headroom. Public assets never call GitHub API or D1. 1,000 businesses x 30 page visits/day = 30,000 visits/day; if every visit and average one interaction produce one telemetry request, ~60,000 analytics requests/day, plus admin traffic; index and dedupe writes may consume more than one row per event. Analytics must degrade first, not public profiles. Configure warning thresholds (e.g. 70/85% observed allowance), global telemetry off switch, no unexpected paid upgrades. Capacity not guaranteed; measure actual traffic and provider dashboard. Public static assets count includes JSON, logos, payment QR and app/fonts, not just businesses. Avoid speculative infinite scaling; if later exceeding limits, migrate published config to another static object store or managed data source while preserving URLs, outside V1.

Official references (agent must verify current behavior and quotas, not assume fixed forever):
- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/configuration/branch-build-controls/
- https://developers.cloudflare.com/pages/platform/pricing/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://docs.github.com/en/rest/git
- https://docs.github.com/en/rest/repos/contents
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

## 14. Deployment and local development

Root commands: `npm ci`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run validate:profiles`. Local dev runs Vite and Wrangler with local D1 and Vite `/api` proxy, demo data explicitly marked, mock GitHub/Pages adapters with fixture state; real integration via dedicated test repo and explicit env flag. Never accidentally commit demo data to production. Provide seed script and sample business fixture with no real payment details. Optional `docker compose up --build` starts local dev services, not required for production. Document ports, prerequisites and one-command setup. Use `.dev.vars` ignored, `.env.example` placeholders; no actual secrets in docs. Configure D1 local migrations and production migration commands using Wrangler; bind database `ANALYTICS_DB`. Use separate staging/production bindings.

Deployment checklist: create private GitHub repo, configure production branch and draft branch, branch permissions compatible with scoped service token, connect Cloudflare Pages to repo, choose monorepo build command and output `apps/web/dist`, production branch only, disable draft previews, set public origin, deploy Worker with narrow API route, set secrets, apply D1 migration, configure domain and HTTPS, validate CORS/cookies and CSP, verify admin login and logout, publish sample approved profile, verify JSON and direct QR route, scan on real phones, inspect analytics, disable demo mode, document backup and rollback. CI workflow runs dependency install, lint/typecheck/tests/profile validation/build on code PRs and production changes; avoid redundant deployments through branch/path filters where supported. Draft commits can run targeted validation without Pages build. Do not claim deployment succeeded unless actually verified.

Headers: CSP restricting scripts to self (avoid unsafe-inline scripts), controlled inline styles only if necessary for theme, images self and explicitly allowed sources/blob/data for local previews as needed, fonts self, connect self/API origin, frame-ancestors none, object-src none, base-uri self, referrer-policy strict-origin-when-cross-origin or no-referrer, X-Content-Type-Options nosniff, permissions-policy restrict unnecessary APIs. Serve JSON as application/json; cache fingerprinted assets long immutable, business JSON short TTL/revalidation, HTML revalidate; test updates after publishing. Static site remains functional when Worker unavailable. Do not enable service worker caching of stale payment destinations; PWA installation optional future, not core. Ensure old cache cannot silently present outdated merchant payment details beyond documented TTL.

## 15. Security, privacy, operations

Threat model: unauthorized admin access, token leakage, XSS from business links, CSRF, malicious file uploads, payment diversion, ID/path traversal, draft exposure, stale deployments, analytics spam, GitHub race conditions, quota exhaustion. Implement all mitigations above, server-side authorization for every private operation, strict input schemas, no raw HTML or shell injection, secure upload handling, reapproval of changed payment details, audit metadata for admin changes, secret rotation instructions, dependency audit and update procedure. Log minimal operational metadata with redaction; never log passwords, authorization headers, cookie contents or private notes. Repository access restricted; backups via secure repo mirror/clone and periodic D1 aggregate export, with retention and restricted access. Test recovery of profiles and permanent URL. Provide abuse reporting and takedown procedure. Obtain business approval for publication and payment details; don't claim legal compliance without review. Privacy notice explains public data, analytics and contact for correction/removal. Keep merchant details intentionally public only with permission. Document tradeoff that Git history can retain deleted data, including payment and contact details. No payment service claims, no official UPI partnership claims. Trademark/domain availability of Loom not verified; keep product branding configurable and review before public launch.

## 16. Implementation milestones (ordered)

1. Bootstrap monorepo, strict TS, shared schemas, fixtures, routes, lint/test pipeline and developer documentation. Deliver working local shell and validation.
2. Build public renderer, theme, responsive layout, contact/share/vCard, all optional link sections and errors. Test static fetch and direct deep links.
3. Implement payment section, validated intent, merchant QR/copy fallback, verification rules; test disabled and malicious data cases.
4. Implement standalone and business QR tools, PNG/SVG/print layouts, decoder tests, canonical URL guards.
5. Implement Worker auth/security and GitHub adapter with mock/test integration. Build private login, overview, business list, editor, theme preview, links CRUD, assets, payment approvals and persistent drafts.
6. Implement batch publishing, conflict handling, idempotency, deployment status and live checks. Prove draft saves do not deploy and one batch produces one production commit.
7. Implement analytics D1 schema, collection, rate controls, dashboards and export. Verify analytics failure is non-blocking.
8. Harden accessibility, security, responsive experience, performance and CI. Write full README, SECURITY, deployment/runbook and production readiness report. Deploy only with provided credentials and explicit environment configuration.

## 17. Acceptance tests and definition of done

| Area | Mandatory acceptance test |
|---|---|
| Identity | Create two businesses, unique UUIDs; edits never change their QR URLs; retired UUID not reused |
| Static delivery | Direct `/b/:uuid` refresh works; only matching business JSON requested; no GitHub/D1 dependency for rendering |
| Optional fields | Missing links/contact/payment produce no empty or broken controls |
| Theme | White/dark/custom card colors, text color, all fonts incl Malayalam, contrast guard, white outer page |
| Link CRUD | Add/edit/delete/disable/reorder; correct link destinations and labels after publish |
| Payment | Approved merchant only; change invalidates approval; correct encoded amount; QR/copy fallback; no payment-success claim |
| QR | Decode PNG/SVG to exact permanent URL; standalone types decode correctly; print no clipping; real-device checklist |
| Admin auth | Unauthorized API denied; no token/password in build; expired/invalid session, CSRF, brute-force control, logout tested |
| Draft | Save survives refresh/browser restart via Git; public page unchanged; no production build |
| Publish | Multiple drafts one production commit; conflict and retries safe; failed deployment never marked live; prior version stays accessible |
| Retirement | Inactive/retired page friendly; removed public data; restore only after proper approval |
| Analytics | Counts per business/date/type, QR attribution, no PII/amount; preview excluded; D1 failure does not block actions |
| Abuse | Malformed UUID, unsafe URL, oversized upload, invalid color/font, invalid event and arbitrary external fetch rejected |
| Responsive | 320/375/430px phones, tablet and desktop; keyboard navigation, focus, contrast, screen reader labels |
| Performance | Static profiles load quickly on simulated mobile connection; lazy admin bundles/fonts; no unnecessary API requests; report measured results |
| Operations | Clean clone installs/builds/tests; documented secrets, deployment, branch rules, quotas, backup/rollback |

Unit tests for schema, URL/UPI/vCard escaping, contrast, ordering, QR encoding, UUID validation, analytics bucketing and payment fingerprint. Integration tests for auth, GitHub API mocked responses, concurrency, batch promotion, draft persistence, D1 UPSERT and query filters. Playwright e2e for new business → draft → edit → batch publish (mock/test environment) → public profile → QR/download → analytics → deactivate. Test production integration separately if credentials exist; clearly distinguish mocked and live checks. No actual payment transaction needed in automated tests. Manual merchant verification and Android/iOS scan tests required prior to real delivery. Report coverage and known limitations. Completion means functioning implementation with all V1 scope, not just generated screens.

## 18. Explicit exclusions and future options

No customer/business accounts, subscriptions, payment gateway, wallet, transaction verification, revenue tracking, AI website builder, native app, full drag-and-drop site editor, SMS/email OTP, Google Sheets, general CMS, custom domains per business, advertising, invasive analytics, inventory/catalogue hosting, CRM or ERP in V1. External menu/catalogue/booking links supported. Optional future business self-service, richer analytics, multilingual interface and alternate storage can be added without changing permanent URLs. Do not silently expand scope or introduce paid dependencies.

## 19. Final handover checklist for AI coding agent

Deliver repository with working code; README quick start; architecture diagram; schema and API documentation; migration; environment template; test suite and results; CI config; Cloudflare/GitHub deployment instructions; administrator usage guide including draft/publish/QR delivery; privacy and security documentation; free-tier assumptions; rollback and backup instructions; explicit list of blockers and remaining manual setup (domain ownership, secrets, merchant verification, provider account configuration, real-device testing, trademark check). Never fabricate credentials or live deployment. Use the proposed product identity consistently, footer only on public business profiles, and keep the production origin configurable. Build the simplest complete implementation that satisfies all acceptance criteria.

**End of master build prompt.**
