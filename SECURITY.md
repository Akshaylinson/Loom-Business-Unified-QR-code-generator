# Security & Privacy Policy (Loom V1)

## Threat Model & Mitigations

| Threat | Mitigation |
|---|---|
| Unauthorized admin access | PBKDF2-HMAC-SHA256 password hashing (100k iterations), constant-time checks, sliding-window login rate limits, HttpOnly HMAC-signed expiring cookies (8h). |
| CSRF & Cross-origin mutations | Strict `Origin` vs `Host` verification, `X-CSRF-Token` validation bound to session ID, `application/json` content-type enforcement. |
| XSS from business data | React safe text rendering everywhere (zero `dangerouslySetInnerHTML`), strict Zod URL validation blocking `javascript:`, `data:`, credentials, and control chars. |
| Malicious file uploads | Canvas re-encoding for logos (WebP <= 512px, <= 200KB), lossless PNG <= 500KB for merchant QR, server-side PNG/WebP magic-byte verification, SVG/HTML rejected. |
| Payment diversion | SHA-256 payment fingerprint (`upi_id`, `payee_name`, `qr_image_url`, `payment_url`, `qr_content_hash`) validated on publish; changes invalidate approval; requires password reauth. |
| Draft exposure | Drafts reside in private `admin-data/` and `loom-drafts` branch outside `public/` and `dist/`. CI checks `dist/` contains zero private paths. |
| Path traversal / ID abuse | Strict canonical lowercase UUID validation and `path.resolve` base-directory containment checks on all file operations. |
| Analytics abuse / PII | D1 stores only Asia/Kolkata daily counts (`daily_metrics`). No IP addresses, customer IDs, payment amounts, or raw URLs are stored. Honors GPC and DNT. |

## Important Tradeoffs

- **Git History Retention**: Because GitHub commits retain historical file revisions, deactivating or retiring a business removes personal/payment data from the latest `public/` output and future CDN deploys, but historical commits remain in Git history unless scrubbed via dedicated history-rewrite maintenance.
- **Stateless Session Revocation**: Rotating `SESSION_SECRET` immediately invalidates all active admin sessions.
- **Secret Rotation**: Rotate `GITHUB_ACCESS_TOKEN`, `CF_API_TOKEN`, `SESSION_SECRET`, and `ADMIN_PASSWORD_HASH` quarterly or immediately upon suspected compromise via `wrangler secret put`.
