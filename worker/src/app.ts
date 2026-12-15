import { Hono, type Context } from 'hono';
import type { AnalyticsEventType } from '../../src/shared/constants';
import { ANALYTICS_EVENT_TYPES, STAGED_IMAGE_FILENAME_PATTERN, DEFAULT_PUBLIC_ORIGIN, LIMITS } from '../../src/shared/constants';
import {
  AnalyticsEventSchema,
  BootstrapAdminRequestSchema,
  CreateBusinessRequestSchema,
  LoginRequestSchema,
  PaymentApprovalRequestSchema,
  PublishRequestSchema,
  PublishValidateRequestSchema,
  ReauthRequestSchema,
  UpdateDraftRequestSchema,
  UuidSchema,
} from '../../src/shared/schemas';
import { sha256Hex, shiftKolkataDay, toKolkataDay } from '../../src/shared/utils';
import {
  createReauthProof,
  createSignedSession,
  hashPasswordPbkdf2,
  SlidingWindowLimiter,
  timingSafeEqualStr,
  verifyPasswordPbkdf2,
  verifyReauthProof,
  verifySignedSession,
} from './auth';
import {
  estimateD1WritesToday,
  exportAnalyticsCsv,
  queryAnalyticsBusinessDetail,
  queryAnalyticsBusinesses,
  queryAnalyticsSummary,
  recordAnalyticsEvent,
  validateDateRange,
  type D1DatabaseLike,
} from './analyticsDb';
import { Registration, TagChange, registerTag, updateTag } from './nfcInventory';
import { StorageConflictError, StorageValidationError, type StorageAdapter } from './storage';

export interface AppRuntimeEnv {
  storage: StorageAdapter;
  analyticsDb: D1DatabaseLike | null;
  sessionSecret: string;
  adminUsername: string;
  adminPasswordHash: string | null;
  publicOrigin: string;
  productionBranch: string;
  draftBranch: string;
  analyticsEnabled: boolean;
  githubConfigured: boolean;
  cloudflarePagesConfigured: boolean;
}

const SESSION_COOKIE_NAME = 'loom_session';
// Production creates an app per request. Keep throttles for the lifetime of the isolate.
const eventsLimiter = new SlidingWindowLimiter(120, 60_000);
const inventoryLimiter = new SlidingWindowLimiter(60, 60_000);

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function buildSessionCookie(c: Context, value: string, maxAgeSeconds: number): string {
  const proto = c.req.header('x-forwarded-proto') || (c.req.url.startsWith('https://') ? 'https' : 'http');
  const isHttps = proto.includes('https');
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function errorJson(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>,
) {
  return c.json(
    {
      error: {
        code,
        message,
        requestId,
        ...(fieldErrors ? { fieldErrors } : {}),
      },
    },
    status,
  );
}

function checkSameOrigin(c: Context): boolean {
  const origin = c.req.header('origin');
  if (!origin) return true;
  const host = c.req.header('x-forwarded-host') || c.req.header('host');
  if (!host) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    // Allow same-origin OR the Pages frontend
    if (originHost === 'loom-business-unified-qr-code-generator.pages.dev') return true;
    return originHost === host.toLowerCase();
  } catch {
    return false;
  }
}

function verifyImageMagicBytes(bytes: Uint8Array): 'png' | 'webp' | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

export function createLoomApp(getEnv: () => AppRuntimeEnv) {
  const app = new Hono();
  const loginLimiter = new SlidingWindowLimiter(5, 5 * 60 * 1000);

  const ALLOWED_ORIGINS = [
    'https://loom-business-unified-qr-code-generator.pages.dev',
    'http://localhost:3000',
  ];

  // CORS preflight
  app.options('/api/v1/*', (c) => {
    const origin = c.req.header('origin') ?? '';
    if (ALLOWED_ORIGINS.includes(origin)) {
      c.header('Access-Control-Allow-Origin', origin);
      c.header('Access-Control-Allow-Credentials', 'true');
      c.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type,X-CSRF-Token,X-Requested-With');
      c.header('Access-Control-Max-Age', '86400');
    }
    return c.body(null, 204);
  });

  // Request ID & cache-control middleware
  app.use('/api/v1/*', async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId' as never, requestId as never);
    await next();
    c.header('X-Request-Id', requestId);
    if (!c.req.path.endsWith('/events')) {
      c.header('Cache-Control', 'no-store');
    }
    // Add CORS headers to every response
    const origin = c.req.header('origin') ?? '';
    if (ALLOWED_ORIGINS.includes(origin)) {
      c.header('Access-Control-Allow-Origin', origin);
      c.header('Access-Control-Allow-Credentials', 'true');
    }
  });

  // Helper to resolve current configured admin credentials (env overrides local setup)
  async function resolveAdminCreds(env: AppRuntimeEnv): Promise<{
    needsSetup: boolean;
    username: string;
    passwordHash: string | null;
  }> {
    if (env.adminPasswordHash) {
      return {
        needsSetup: false,
        username: env.adminUsername,
        passwordHash: env.adminPasswordHash,
      };
    }
    const local = await env.storage.getLocalAdminOverride();
    if (local) {
      return { needsSetup: false, username: local.username, passwordHash: local.passwordHash };
    }
    return { needsSetup: true, username: env.adminUsername, passwordHash: null };
  }

  // Require authenticated admin session (+ CSRF on mutations)
  async function requireAdmin(c: Context): Promise<{ username: string; csrfToken: string } | Response> {
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const cookies = parseCookies(c.req.header('cookie'));
    const session = await verifySignedSession(cookies[SESSION_COOKIE_NAME], env.sessionSecret);
    if (!session) {
      return errorJson(c, 401, 'UNAUTHORIZED', 'Authentication required', requestId);
    }

    const method = c.req.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      if (!checkSameOrigin(c)) {
        return errorJson(c, 403, 'FORBIDDEN_ORIGIN', 'Cross-origin mutation rejected', requestId);
      }
      const csrf = c.req.header('x-csrf-token');
      if (!csrf || !timingSafeEqualStr(csrf, session.csrfToken)) {
        return errorJson(c, 403, 'INVALID_CSRF', 'Missing or invalid CSRF token', requestId);
      }
      const ct = c.req.header('content-type') ?? '';
      if (!ct.includes('application/json')) {
        return errorJson(c, 400, 'INVALID_CONTENT_TYPE', 'application/json required', requestId);
      }
    }

    return { username: session.payload.sub, csrfToken: session.csrfToken };
  }

  // --- AUTH ENDPOINTS ---

  app.get('/api/v1/auth/session', async (c) => {
    const env = getEnv();
    const creds = await resolveAdminCreds(env);
    const cookies = parseCookies(c.req.header('cookie'));
    const session = await verifySignedSession(cookies[SESSION_COOKIE_NAME], env.sessionSecret);
    if (!session) {
      return c.json({
        data: {
          authenticated: false,
          needsSetup: creds.needsSetup,
          username: null,
          expiresAt: null,
          csrfToken: null,
        },
      });
    }
    return c.json({
      data: {
        authenticated: true,
        needsSetup: false,
        username: session.payload.sub,
        expiresAt: new Date(session.payload.exp * 1000).toISOString(),
        csrfToken: session.csrfToken,
      },
    });
  });

  app.post('/api/v1/auth/bootstrap', async (c) => {
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    if (!checkSameOrigin(c)) {
      return errorJson(c, 403, 'FORBIDDEN_ORIGIN', 'Cross-origin request rejected', requestId);
    }
    const creds = await resolveAdminCreds(env);
    if (!creds.needsSetup) {
      return errorJson(c, 403, 'ALREADY_CONFIGURED', 'Admin account is already configured', requestId);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = BootstrapAdminRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Provide a valid username and password (min 10 chars)', requestId);
    }

    const hash = await hashPasswordPbkdf2(parsed.data.password);
    await env.storage.setLocalAdminOverride(parsed.data.username, hash);
    const session = await createSignedSession(parsed.data.username, env.sessionSecret);
    c.header('Set-Cookie', buildSessionCookie(c, session.token, LIMITS.SESSION_TTL_SECONDS));
    return c.json({
      data: {
        authenticated: true,
        needsSetup: false,
        username: parsed.data.username,
        expiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
      },
    });
  });

  app.post('/api/v1/auth/login', async (c) => {
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    if (!checkSameOrigin(c)) {
      return errorJson(c, 403, 'FORBIDDEN_ORIGIN', 'Cross-origin request rejected', requestId);
    }

    const clientKey = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local';
    const rate = loginLimiter.check(clientKey);
    if (!rate.allowed) {
      c.header('Retry-After', String(rate.retryAfterSec));
      return errorJson(c, 429, 'RATE_LIMITED', 'Too many login attempts. Try again shortly.', requestId);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = LoginRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 400, 'INVALID_REQUEST', 'Invalid login request', requestId);
    }

    const creds = await resolveAdminCreds(env);
    if (!creds.passwordHash) {
      return errorJson(c, 401, 'INVALID_CREDENTIALS', 'Invalid username or password', requestId);
    }

    const userMatches = timingSafeEqualStr(parsed.data.username, creds.username);
    const passMatches = await verifyPasswordPbkdf2(parsed.data.password, creds.passwordHash);
    if (!userMatches || !passMatches) {
      loginLimiter.recordFailure(clientKey);
      return errorJson(c, 401, 'INVALID_CREDENTIALS', 'Invalid username or password', requestId);
    }

    loginLimiter.clear(clientKey);
    const session = await createSignedSession(creds.username, env.sessionSecret);
    c.header('Set-Cookie', buildSessionCookie(c, session.token, LIMITS.SESSION_TTL_SECONDS));
    return c.json({
      data: {
        authenticated: true,
        needsSetup: false,
        username: creds.username,
        expiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
      },
    });
  });

  app.post('/api/v1/auth/logout', async (c) => {
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    if (!checkSameOrigin(c)) {
      return errorJson(c, 403, 'FORBIDDEN_ORIGIN', 'Cross-origin request rejected', requestId);
    }
    c.header('Set-Cookie', buildSessionCookie(c, '', 0));
    return c.json({ data: { ok: true, requestId } });
  });

  app.post('/api/v1/auth/reauth', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const body = await c.req.json().catch(() => null);
    const parsed = ReauthRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Invalid reauthentication payload', requestId);
    }

    const creds = await resolveAdminCreds(env);
    if (!creds.passwordHash || !(await verifyPasswordPbkdf2(parsed.data.password, creds.passwordHash))) {
      return errorJson(c, 401, 'INVALID_CREDENTIALS', 'Password verification failed', requestId);
    }

    const { proof, expiresAt } = await createReauthProof(
      env.sessionSecret,
      auth.username,
      parsed.data.action,
      parsed.data.businessId,
    );
    return c.json({ data: { reauth_proof: proof, expires_at: expiresAt } });
  });

  // --- ADMIN OVERVIEW & BUSINESSES ---

  app.get('/api/v1/admin/overview', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    let records: Awaited<ReturnType<typeof env.storage.listBusinesses>>;
    let history: Awaited<ReturnType<typeof env.storage.listPublishHistory>>;
    try {
      [records, history] = await Promise.all([
        env.storage.listBusinesses(),
        env.storage.listPublishHistory(),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Storage unavailable';
      if (msg.includes('rate limit') || msg.includes('GitHub API error')) {
        return errorJson(c, 503, 'STORAGE_UNAVAILABLE', `GitHub API temporarily unavailable: ${msg}`, requestId);
      }
      throw err;
    }

    let publishedActive = 0;
    let publishedInactive = 0;
    let publishedRetired = 0;
    let pendingDrafts = 0;
    let deploying = 0;
    let failedDeployments = 0;

    const summaries = records.map((rec) => {
      if (rec.published) {
        if (rec.published.status === 'active') publishedActive++;
        else if (rec.published.status === 'inactive') publishedInactive++;
        else if (rec.published.status === 'retired') publishedRetired++;
      }
      if (rec.metadata.has_pending_draft) pendingDrafts++;
      if (rec.metadata.deployment_state === 'deploying' || rec.metadata.deployment_state === 'committed') deploying++;
      if (
        rec.metadata.deployment_state === 'deployment_failed' ||
        rec.metadata.deployment_state === 'verification_failed'
      ) {
        failedDeployments++;
      }
      const current = rec.draft ?? rec.published;
      return {
        business_id: rec.business_id,
        business_name:
          (current && 'business_name' in current ? current.business_name : undefined) ?? rec.business_id,
        category: current && 'category' in current ? current.category : null,
        status: current?.status ?? 'active',
        has_pending_draft: rec.metadata.has_pending_draft,
        intended_action: rec.metadata.intended_action,
        deployment_state: rec.metadata.deployment_state,
        payment_enabled: Boolean(current && 'payment' in current && current.payment.enabled),
        payment_verified: rec.payment_verified,
        draft_revision: rec.metadata.draft_revision,
        updated_at: current?.updated_at ?? new Date().toISOString(),
        last_published_at: rec.metadata.last_published_at,
      };
    });

    const today = toKolkataDay(new Date());
    const from30 = shiftKolkataDay(today, -29);
    const analyticsSummary = env.analyticsDb
      ? await queryAnalyticsSummary(env.analyticsDb, from30, today)
      : null;

    return c.json({
      data: {
        counts: {
          total_registered: records.length,
          published_active: publishedActive,
          published_inactive: publishedInactive,
          published_retired: publishedRetired,
          pending_drafts: pendingDrafts,
          deploying,
          failed_deployments: failedDeployments,
        },
        recent_businesses: [...summaries]
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .slice(0, 6),
        recent_publishes: history.slice(0, 5),
        analytics_30d: {
          profile_visits: analyticsSummary?.totals.profile_visits ?? 0,
          qr_visits: analyticsSummary?.totals.qr_visits ?? 0,
          nfc_visits: analyticsSummary?.totals.nfc_visits ?? 0,
          total_interactions: analyticsSummary?.totals.total_interactions ?? 0,
          engagement_ratio: analyticsSummary?.totals.engagement_ratio ?? null,
        },
      },
    });
  });

  app.get('/api/v1/admin/businesses', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const q = (c.req.query('q') ?? '').trim().toLowerCase();
    const statusFilter = (c.req.query('status') ?? '').trim();
    const sort = (c.req.query('sort') ?? 'updated_desc').trim();
    const page = Math.max(1, Number(c.req.query('page') ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(c.req.query('pageSize') ?? 20) || 20));

    let records: Awaited<ReturnType<typeof env.storage.listBusinesses>>;
    try {
      records = await env.storage.listBusinesses();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Storage unavailable';
      return errorJson(c, 503, 'STORAGE_UNAVAILABLE', `GitHub API temporarily unavailable: ${msg}`, requestId);
    }
    let summaries = records.map((rec) => {
      const current = rec.draft ?? rec.published;
      return {
        business_id: rec.business_id,
        business_name:
          (current && 'business_name' in current ? current.business_name : undefined) ?? rec.business_id,
        category: current && 'category' in current ? current.category : null,
        status: current?.status ?? 'active',
        has_pending_draft: rec.metadata.has_pending_draft,
        intended_action: rec.metadata.intended_action,
        deployment_state: rec.metadata.deployment_state,
        payment_enabled: Boolean(current && 'payment' in current && current.payment.enabled),
        payment_verified: rec.payment_verified,
        draft_revision: rec.metadata.draft_revision,
        updated_at: current?.updated_at ?? new Date().toISOString(),
        last_published_at: rec.metadata.last_published_at,
      };
    });

    if (q) {
      summaries = summaries.filter(
        (b) =>
          b.business_name.toLowerCase().includes(q) ||
          b.business_id.toLowerCase().includes(q) ||
          (b.category ?? '').toLowerCase().includes(q),
      );
    }
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'pending_draft') {
        summaries = summaries.filter((b) => b.has_pending_draft);
      } else {
        summaries = summaries.filter((b) => b.status === statusFilter);
      }
    }

    summaries.sort((a, b) => {
      if (sort === 'name_asc') return a.business_name.localeCompare(b.business_name);
      if (sort === 'name_desc') return b.business_name.localeCompare(a.business_name);
      return b.updated_at.localeCompare(a.updated_at);
    });

    const total = summaries.length;
    const start = (page - 1) * pageSize;
    return c.json({
      data: {
        items: summaries.slice(start, start + pageSize),
        total,
        page,
        pageSize,
      },
    });
  });

  app.post('/api/v1/admin/businesses', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const body = await c.req.json().catch(() => null);
    const parsed = CreateBusinessRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Invalid business creation data', requestId);
    }

    const created = await env.storage.createBusiness(parsed.data);
    return c.json({ data: created }, 201);
  });

  app.get('/api/v1/admin/businesses/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const rec = await env.storage.getBusiness(id);
    if (!rec) {
      return errorJson(c, 404, 'NOT_FOUND', 'Business not found', requestId);
    }
    return c.json({ data: rec });
  });

  app.put('/api/v1/admin/businesses/:id/draft', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const rawText = await c.req.text();
    if (new TextEncoder().encode(rawText).byteLength > LIMITS.MAX_JSON_BYTES) {
      return errorJson(c, 413, 'PAYLOAD_TOO_LARGE', 'Profile payload exceeds 64 KiB limit', requestId);
    }
    let body: unknown = null;
    try {
      body = JSON.parse(rawText);
    } catch {
      return errorJson(c, 400, 'INVALID_JSON', 'Malformed JSON body', requestId);
    }

    const parsed = UpdateDraftRequestSchema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'profile';
        fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
      }
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Profile validation failed', requestId, fieldErrors);
    }

    try {
      const saved = await env.storage.saveDraft(
        id,
        parsed.data.profile,
        parsed.data.metadata,
        parsed.data.expected_revision,
      );
      return c.json({ data: saved });
    } catch (err) {
      if (err instanceof StorageConflictError) {
        return errorJson(c, 409, 'REVISION_CONFLICT', err.message, requestId);
      }
      if (err instanceof StorageValidationError) {
        return errorJson(c, 422, 'VALIDATION_ERROR', err.message, requestId);
      }
      throw err;
    }
  });

  app.post('/api/v1/admin/businesses/:id/assets', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const body = (await c.req.json().catch(() => null)) as {
      kind?: 'logo' | 'cover' | 'payment_qr';
      dataUrl?: string;
      qrContentHash?: string | null;
    } | null;

    if (!body || (body.kind !== 'logo' && body.kind !== 'payment_qr' && body.kind !== 'cover') || typeof body.dataUrl !== 'string') {
      return errorJson(c, 400, 'INVALID_ASSET', 'Invalid asset upload request', requestId);
    }

    const match = body.dataUrl.match(/^data:image\/(png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match?.[2]) {
      return errorJson(
        c,
        422,
        'UNSUPPORTED_IMAGE_FORMAT',
        'Only re-encoded PNG or WebP images are accepted (SVG/HTML rejected).',
        requestId,
      );
    }

    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const maxBytes = {
      logo: LIMITS.MAX_LOGO_OUTPUT_BYTES,
      payment_qr: LIMITS.MAX_QR_ASSET_BYTES,
      cover: LIMITS.MAX_COVER_OUTPUT_BYTES,
    }[body.kind];
    if (bytes.byteLength > maxBytes) {
      return errorJson(
        c,
        413,
        'ASSET_TOO_LARGE',
        `Image exceeds ${Math.round(maxBytes / 1024)} KB limit.`,
        requestId,
      );
    }

    const detectedExt = verifyImageMagicBytes(bytes);
    if (!detectedExt) {
      return errorJson(c, 422, 'INVALID_IMAGE_BYTES', 'File contents do not match PNG or WebP signature.', requestId);
    }

    const contentHash = await sha256Hex(bytes);
    const staged = await env.storage.stageAsset(id, {
      kind: body.kind,
      bytes,
      ext: detectedExt,
      contentHash,
      qrContentHash: body.qrContentHash ?? null,
    });

    return c.json({
      data: {
        asset_url: staged.asset_url,
        content_hash: staged.content_hash,
        qr_content_hash: body.qrContentHash ?? null,
      },
    });
  });

  app.on('GET', [
    '/api/v1/admin/businesses/:id/assets/:filename',
    '/api/v1/admin/businesses/:id/covers/:filename',
  ], async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const { id, filename } = c.req.param();
    if (!UuidSchema.safeParse(id).success || !STAGED_IMAGE_FILENAME_PATTERN.test(filename)) return c.notFound();
    const bytes = await getEnv().storage.readStagedImage(id, filename);
    if (!bytes) return c.notFound();
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': filename.endsWith('.webp') ? 'image/webp' : 'image/png',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  app.delete('/api/v1/admin/businesses/:id/draft', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }
    const res = await env.storage.discardDraft(id);
    return c.json({ data: res });
  });

  app.post('/api/v1/admin/businesses/:id/deactivate', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }
    const updated = await env.storage.stageDeactivate(id);
    return c.json({ data: updated });
  });

  app.post('/api/v1/admin/businesses/:id/restore', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }
    try {
      const updated = await env.storage.stageRestore(id);
      return c.json({ data: updated });
    } catch (err) {
      if (err instanceof StorageValidationError) {
        return errorJson(c, 422, 'RESTORE_UNAVAILABLE', err.message, requestId);
      }
      throw err;
    }
  });

  app.delete('/api/v1/admin/businesses/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }
    const body = (await c.req.json().catch(() => null)) as { reauth_proof?: string } | null;
    const ok = await verifyReauthProof(
      body?.reauth_proof,
      env.sessionSecret,
      auth.username,
      'retire_business',
      id,
    );
    if (!ok) {
      return errorJson(c, 403, 'REAUTH_REQUIRED', 'Reauthentication required to retire a business profile', requestId);
    }
    const updated = await env.storage.stageRetire(id);
    return c.json({ data: updated });
  });

  app.post('/api/v1/admin/businesses/:id/payment-approval', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = PaymentApprovalRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Provide a valid verification record and reauth proof', requestId);
    }

    const ok = await verifyReauthProof(
      parsed.data.reauth_proof,
      env.sessionSecret,
      auth.username,
      'payment_approval',
      id,
    );
    if (!ok) {
      return errorJson(c, 403, 'REAUTH_REQUIRED', 'Valid reauthentication proof required for payment approval', requestId);
    }

    const updated = await env.storage.recordPaymentApproval(
      id,
      parsed.data.verification_record,
      parsed.data.qr_content_hash ?? null,
    );
    return c.json({ data: updated });
  });

  // --- DRAFTS & BATCH PUBLISHING ---

  app.get('/api/v1/admin/drafts', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const [items, recentPublishes] = await Promise.all([
      env.storage.listDrafts(),
      env.storage.listPublishHistory(),
    ]);
    return c.json({ data: { items, recent_publishes: recentPublishes } });
  });

  app.post('/api/v1/admin/publish/validate', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const body = await c.req.json().catch(() => null);
    const parsed = PublishValidateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Provide at least one valid business UUID', requestId);
    }

    const result = await env.storage.validatePublish(parsed.data.business_ids);
    return c.json({ data: result });
  });

  app.post('/api/v1/admin/publish', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const body = await c.req.json().catch(() => null);
    const parsed = PublishRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'Invalid publish request payload', requestId);
    }

    const validation = await env.storage.validatePublish(parsed.data.items.map((i) => i.business_id));
    if (!validation.can_publish) {
      return errorJson(c, 422, 'PUBLISH_VALIDATION_FAILED', 'One or more selected drafts failed validation', requestId);
    }

    if (validation.requires_reauth) {
      const ok = await verifyReauthProof(
        parsed.data.reauth_proof,
        env.sessionSecret,
        auth.username,
        'publish_destructive',
      );
      if (!ok) {
        return errorJson(
          c,
          403,
          'REAUTH_REQUIRED',
          'Reauthentication proof required when publishing payment-enabled or retired profiles',
          requestId,
        );
      }
    }

    try {
      const record = await env.storage.publishBatch(
        parsed.data.items,
        parsed.data.idempotency_key,
        parsed.data.commit_message,
      );
      return c.json({ data: record });
    } catch (err) {
      if (err instanceof StorageConflictError) {
        return errorJson(c, 409, 'REVISION_CONFLICT', err.message, requestId);
      }
      if (err instanceof StorageValidationError) {
        return errorJson(c, 422, 'PUBLISH_VALIDATION_FAILED', err.message, requestId);
      }
      throw err;
    }
  });

  app.get('/api/v1/admin/publish/:commit', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();
    const commit = c.req.param('commit');
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(commit)) {
      return errorJson(c, 400, 'INVALID_COMMIT', 'Invalid commit identifier', requestId);
    }
    const status = await env.storage.getPublishStatus(commit);
    if (!status) {
      return errorJson(c, 404, 'NOT_FOUND', 'Publish record not found', requestId);
    }
    return c.json({ data: status });
  });

  app.on(['GET','POST','PATCH'], ['/api/v1/admin/businesses/:id/tags','/api/v1/admin/businesses/:id/tags/:tag'], async c => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const { analyticsDb: db, publicOrigin, storage } = getEnv();
    const requestId = c.get('requestId' as never) as string;
    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) return errorJson(c,400,'INVALID_UUID','Invalid business UUID',requestId);
    if (!db) return errorJson(c,503,'NO_INVENTORY','NFC inventory is unavailable',requestId);
    if (c.req.method !== 'GET') {
      if (!inventoryLimiter.check(auth.username).allowed) return errorJson(c,429,'RATE_LIMIT','Too many inventory changes. Try again in a minute.',requestId);
      inventoryLimiter.recordFailure(auth.username);
    }
    const tag = c.req.param('tag');
    if (c.req.method === 'GET' && !tag) {
      const rows = await db.prepare('SELECT * FROM nfc_tags WHERE business_id=? ORDER BY created_at DESC').bind(id).all();
      return c.json({ data: { items: rows.results } });
    }
    const body = await c.req.json().catch(() => null);
    if (c.req.method === 'POST' && !tag) {
      const parsed = Registration.safeParse(body);
      if (!parsed.success) return errorJson(c,422,'INVALID_TAG','Invalid tag registration fields',requestId);
      if (!await storage.getBusiness(id)) return errorJson(c,404,'NOT_FOUND','Business not found',requestId);
      return c.json({ data: await registerTag(db,publicOrigin,id,parsed.data) },201);
    }
    if (c.req.method === 'PATCH' && tag) {
      const parsed = TagChange.safeParse(body);
      if (!parsed.success) return errorJson(c,422,'INVALID_CHANGE','Invalid inventory action',requestId);
      if (parsed.data.action === 'distribute' && !await storage.isPublishedBusinessValidForTelemetry(id)) {
        return errorJson(c,409,'NOT_LIVE','Verify that the published profile is active before distribution.',requestId);
      }
      const changed = await updateTag(db,publicOrigin,id,tag,parsed.data);
      if (!changed) return errorJson(c,409,'TAG_CONFLICT','Tag state or destination differs. Reload inventory before retrying.',requestId);
      return c.json({ data: changed });
    }
    return c.notFound();
  });

  app.use('/api/v1/admin/analytics/*', async (c,next) => {
    const filter = c.req.query('source');
    if (filter && !['qr','nfc','other'].includes(filter)) return c.json({ error: { code: 'INVALID_SOURCE', message: 'Invalid access source' } },400);
    await next();
  });
  // --- ADMIN ANALYTICS ---

  app.get('/api/v1/admin/analytics/summary', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const today = toKolkataDay(new Date());
    const from = c.req.query('from') ?? shiftKolkataDay(today, -29);
    const to = c.req.query('to') ?? today;
    const rangeCheck = validateDateRange(from, to);
    if (!rangeCheck.valid) {
      return errorJson(c, 400, 'INVALID_DATE_RANGE', rangeCheck.error ?? 'Invalid date range', requestId);
    }

    const rawEventType = c.req.query('eventType');
    let eventType: AnalyticsEventType | undefined;
    if (rawEventType) {
      if (!(ANALYTICS_EVENT_TYPES as readonly string[]).includes(rawEventType)) {
        return errorJson(c, 400, 'INVALID_EVENT_TYPE', 'Invalid event type filter', requestId);
      }
      eventType = rawEventType as AnalyticsEventType;
    }

    if (!env.analyticsDb) {
      return c.json({
        data: {
          range: { from, to, timezone: 'Asia/Kolkata' },
          analytics_enabled: false,
          totals: {
            profile_visits: 0,
            qr_visits: 0, nfc_visits: 0, other_visits: 0,
            total_interactions: 0,
            engagement_ratio: null,
            active_businesses_with_traffic: 0,
          },
          daily_series: [],
          by_event_type: [],
        },
      });
    }

    const summary = await queryAnalyticsSummary(env.analyticsDb, from, to, eventType, c.req.query('source'));
    return c.json({ data: { ...summary, analytics_enabled: env.analyticsEnabled } });
  });

  app.get('/api/v1/admin/analytics/businesses', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const today = toKolkataDay(new Date());
    const from = c.req.query('from') ?? shiftKolkataDay(today, -29);
    const to = c.req.query('to') ?? today;
    const rangeCheck = validateDateRange(from, to);
    if (!rangeCheck.valid) {
      return errorJson(c, 400, 'INVALID_DATE_RANGE', rangeCheck.error ?? 'Invalid date range', requestId);
    }

    if (!env.analyticsDb) return c.json({ data: { items: [] } });
    let records: Awaited<ReturnType<typeof env.storage.listBusinesses>>;
    try {
      records = await env.storage.listBusinesses();
    } catch {
      records = [];
    }
    const items = await queryAnalyticsBusinesses(env.analyticsDb, from, to, records, c.req.query('source'));
    return c.json({ data: { items } });
  });

  app.get('/api/v1/admin/analytics/businesses/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const id = c.req.param('id');
    if (!UuidSchema.safeParse(id).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const today = toKolkataDay(new Date());
    const from = c.req.query('from') ?? shiftKolkataDay(today, -29);
    const to = c.req.query('to') ?? today;
    const rangeCheck = validateDateRange(from, to);
    if (!rangeCheck.valid) {
      return errorJson(c, 400, 'INVALID_DATE_RANGE', rangeCheck.error ?? 'Invalid date range', requestId);
    }

    const record = await env.storage.getBusiness(id);
    if (!env.analyticsDb) {
      return c.json({
        data: {
          business_id: id,
          business_name: record?.draft?.business_name ?? id,
          range: { from, to, timezone: 'Asia/Kolkata' },
          totals: { visits: 0, qr_visits: 0, nfc_visits: 0, other_visits: 0, interactions: 0, engagement_ratio: null },
          daily_series: [],
          by_event_type: [],
          link_breakdown: [], tag_breakdown: [],
        },
      });
    }

    const detail = await queryAnalyticsBusinessDetail(env.analyticsDb, id, from, to, record, c.req.query('source'));
    return c.json({ data: detail });
  });

  app.get('/api/v1/admin/analytics/export', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();
    const requestId = (c.get('requestId' as never) as string | undefined) ?? crypto.randomUUID();

    const today = toKolkataDay(new Date());
    const from = c.req.query('from') ?? shiftKolkataDay(today, -29);
    const to = c.req.query('to') ?? today;
    const rangeCheck = validateDateRange(from, to);
    if (!rangeCheck.valid) {
      return errorJson(c, 400, 'INVALID_DATE_RANGE', rangeCheck.error ?? 'Invalid date range', requestId);
    }

    const businessId = c.req.query('businessId');
    if (businessId && !UuidSchema.safeParse(businessId).success) {
      return errorJson(c, 400, 'INVALID_UUID', 'Invalid business UUID', requestId);
    }

    const records = await env.storage.listBusinesses().catch(() => [] as Awaited<ReturnType<typeof env.storage.listBusinesses>>);
    const csv = env.analyticsDb
      ? await exportAnalyticsCsv(env.analyticsDb, from, to, records, businessId, c.req.query('source'))
      : 'day_ist,business_id,business_name,event_type,dimension,count,source\r\n';

    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="loom-analytics-${from}-to-${to}.csv"`);
    return c.body(csv);
  });

  // --- SETTINGS & QUOTAS ---

  app.get('/api/v1/admin/settings', async (c) => {
    const auth = await requireAdmin(c);
    if (auth instanceof Response) return auth;
    const env = getEnv();

    const history = await env.storage.listPublishHistory();
    const currentMonthPrefix = toKolkataDay(new Date()).slice(0, 7);
    const monthlyBuilds = history.filter((h) => h.created_at.startsWith(currentMonthPrefix)).length;
    const ratio = monthlyBuilds / LIMITS.PAGES_MONTHLY_BUILD_LIMIT;
    const buildWarningLevel = ratio >= 0.85 ? 'critical' : ratio >= 0.7 ? 'warning' : 'normal';
    const d1WritesToday = env.analyticsDb ? await estimateD1WritesToday(env.analyticsDb) : 0;

    return c.json({
      data: {
        public_origin: env.publicOrigin || DEFAULT_PUBLIC_ORIGIN,
        production_branch: env.productionBranch,
        draft_branch: env.draftBranch,
        analytics_enabled: env.analyticsEnabled,
        storage_mode: env.storage.mode,
        github_configured: env.githubConfigured,
        cloudflare_pages_configured: env.cloudflarePagesConfigured,
        quotas: {
          monthly_builds_estimated: monthlyBuilds,
          monthly_build_limit: LIMITS.PAGES_MONTHLY_BUILD_LIMIT,
          build_warning_level: buildWarningLevel,
          d1_writes_today_estimated: d1WritesToday,
          d1_daily_write_limit: LIMITS.D1_DAILY_WRITE_LIMIT,
          worker_requests_limit_daily: LIMITS.WORKER_DAILY_REQ_LIMIT,
        },
      },
    });
  });

  // --- PUBLIC NON-BLOCKING TELEMETRY ---

  app.post('/api/v1/events', async (c) => {
    const env = getEnv();
    if (!env.analyticsEnabled || !env.analyticsDb) {
      return c.body(null, 204);
    }
    if (!checkSameOrigin(c)) {
      return c.body(null, 204);
    }

    const clientKey = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local';
    if (!eventsLimiter.check(clientKey).allowed) {
      return c.body(null, 204);
    }
    eventsLimiter.recordFailure(clientKey);

    const raw = await c.req.text();
    if (raw.length > 2048) {
      return c.body(null, 204);
    }
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.body(null, 204);
    }

    const parsed = AnalyticsEventSchema.safeParse(body);
    if (!parsed.success) {
      return c.body(null, 204);
    }

    try {
      const validTarget = await env.storage.isPublishedBusinessValidForTelemetry(
        parsed.data.businessId, parsed.data.linkId,
      );
      if (!validTarget) return c.body(null, 204);

      await recordAnalyticsEvent(env.analyticsDb, parsed.data);
    } catch {
      // Never error back to customer browser if D1 is unavailable
    }
    return c.body(null, 204);
  });

  return app;
}
