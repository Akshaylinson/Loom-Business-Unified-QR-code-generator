import type { TapTag, TagAction, AccessSource } from '@shared/nfc';
import type {
  AdminBusinessRecord,
  ApiErrorBody,
  ApiSuccessBody,
  BusinessListSummary,
  PublishBatchItemValidation,
  PublishRecord,
} from '@shared/types';
import type { AnalyticsEventType } from '@shared/constants';

let csrfTokenMemory: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfTokenMemory = token;
}

export function getCsrfToken(): string | null {
  return csrfTokenMemory;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  requestId?: string;
  fieldErrors?: Record<string, string[]>;

  constructor(status: number, body: ApiErrorBody['error'] | { code: string; message: string }) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    if ('requestId' in body) this.requestId = body.requestId;
    if ('fieldErrors' in body) this.fieldErrors = body.fieldErrors;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (csrfTokenMemory) {
      headers.set('X-CSRF-Token', csrfTokenMemory);
    }
    headers.set('X-Requested-With', 'LoomAdmin');
  }

  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errBody = parsed as ApiErrorBody | null;
    throw new ApiClientError(res.status, errBody?.error ?? { code: 'HTTP_ERROR', message: `Request failed (${res.status})` });
  }

  return (parsed as ApiSuccessBody<T>).data;
}

export interface SessionInfo {
  authenticated: boolean;
  needsSetup: boolean;
  username: string | null;
  expiresAt: string | null;
  csrfToken: string | null;
}

export interface OverviewStats {
  counts: {
    total_registered: number;
    published_active: number;
    published_inactive: number;
    published_retired: number;
    pending_drafts: number;
    deploying: number;
    failed_deployments: number;
  };
  recent_businesses: BusinessListSummary[];
  recent_publishes: PublishRecord[];
  analytics_30d: {
    nfc_visits: number;
    profile_visits: number;
    qr_visits: number;
    total_interactions: number;
    engagement_ratio: number | null;
  };
}

export interface AnalyticsSummaryResponse {
  range: { from: string; to: string; timezone: string };
  analytics_enabled: boolean;
  totals: {
    profile_visits: number;
    qr_visits: number; nfc_visits: number; other_visits: number;
    total_interactions: number;
    engagement_ratio: number | null;
    active_businesses_with_traffic: number;
  };
  daily_series: Array<{ day: string; visits: number; qr_visits: number; nfc_visits: number; other_visits: number; interactions: number }>;
  by_event_type: Array<{ event_type: AnalyticsEventType; count: number }>;
}

export interface AnalyticsBusinessRow {
  business_id: string;
  business_name: string;
  status: string;
  visits: number;
  qr_visits: number; nfc_visits: number; other_visits: number;
  interactions: number;
  engagement_ratio: number | null;
}

export interface AnalyticsBusinessDetail {
  business_id: string;
  business_name: string;
  range: { from: string; to: string; timezone: string };
  totals: { visits: number; qr_visits: number; nfc_visits: number; other_visits: number; interactions: number; engagement_ratio: number | null };
  daily_series: Array<{ day: string; visits: number; qr_visits: number; nfc_visits: number; other_visits: number; interactions: number }>;
  by_event_type: Array<{ event_type: string; count: number }>;
  tag_breakdown: Array<Pick<TapTag, 'id'|'label'|'product'|'placement'|'status'> & {visits: number; last_visit: string | null}>;
  link_breakdown: Array<{ link_id: string; label: string; link_type: string; clicks: number; deleted: boolean }>;
}

export interface AdminSettingsInfo {
  public_origin: string;
  production_branch: string;
  draft_branch: string;
  analytics_enabled: boolean;
  storage_mode: 'github' | 'local';
  github_configured: boolean;
  cloudflare_pages_configured: boolean;
  quotas: {
    monthly_builds_estimated: number;
    monthly_build_limit: number;
    build_warning_level: 'normal' | 'warning' | 'critical';
    d1_writes_today_estimated: number;
    d1_daily_write_limit: number;
    worker_requests_limit_daily: number;
  };
}

export const adminApi = {
  getSession: async (): Promise<SessionInfo> => {
    const data = await apiRequest<SessionInfo>('/auth/session');
    setCsrfToken(data.csrfToken);
    return data;
  },
  login: async (username: string, password: string): Promise<SessionInfo> => {
    const data = await apiRequest<SessionInfo>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setCsrfToken(data.csrfToken);
    return data;
  },
  bootstrapAdmin: async (username: string, password: string): Promise<SessionInfo> => {
    const data = await apiRequest<SessionInfo>('/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setCsrfToken(data.csrfToken);
    return data;
  },
  logout: async (): Promise<void> => {
    await apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST', body: '{}' });
    setCsrfToken(null);
  },
  reauth: async (
    password: string,
    action: 'payment_approval' | 'publish_destructive' | 'retire_business',
    businessId?: string,
  ): Promise<{ reauth_proof: string; expires_at: string }> => {
    return apiRequest('/auth/reauth', {
      method: 'POST',
      body: JSON.stringify({ password, action, ...(businessId ? { businessId } : {}) }),
    });
  },
  getOverview: (): Promise<OverviewStats> => apiRequest('/admin/overview'),
  listBusinesses: (params?: { q?: string; status?: string; sort?: string; page?: number; pageSize?: number }): Promise<{
    items: BusinessListSummary[];
    total: number;
    page: number;
    pageSize: number;
  }> => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status) sp.set('status', params.status);
    if (params?.sort) sp.set('sort', params.sort);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return apiRequest(`/admin/businesses${qs ? `?${qs}` : ''}`);
  },
  createBusiness: (payload: {
    business_name: string;
    category?: string | null;
    tagline?: string | null;
    owner_name?: string | null;
    owner_contact?: string | null;
  }): Promise<AdminBusinessRecord> =>
    apiRequest('/admin/businesses', { method: 'POST', body: JSON.stringify(payload) }),
  getBusiness: (id: string): Promise<AdminBusinessRecord> => apiRequest(`/admin/businesses/${id}`),
  saveDraft: (
    id: string,
    payload: { profile: unknown; metadata?: unknown; expected_revision: number },
  ): Promise<AdminBusinessRecord> =>
    apiRequest(`/admin/businesses/${id}/draft`, { method: 'PUT', body: JSON.stringify(payload) }),
  uploadAsset: async (
    id: string,
    kind: 'logo' | 'cover' | 'payment_qr',
    dataUrl: string,
    contentHash: string,
    qrContentHash?: string | null,
  ): Promise<{ asset_url: string; content_hash: string; qr_content_hash: string | null }> =>
    apiRequest(`/admin/businesses/${id}/assets`, {
      method: 'POST',
      body: JSON.stringify({ kind, dataUrl, contentHash, qrContentHash }),
    }),
  discardDraft: (id: string): Promise<{ discarded: boolean }> =>
    apiRequest(`/admin/businesses/${id}/draft`, { method: 'DELETE', body: '{}' }),
  deactivateBusiness: (id: string): Promise<AdminBusinessRecord> =>
    apiRequest(`/admin/businesses/${id}/deactivate`, { method: 'POST', body: '{}' }),
  restoreBusiness: (id: string): Promise<AdminBusinessRecord> =>
    apiRequest(`/admin/businesses/${id}/restore`, { method: 'POST', body: '{}' }),
  retireBusiness: (id: string, reauthProof: string): Promise<AdminBusinessRecord> =>
    apiRequest(`/admin/businesses/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reauth_proof: reauthProof }),
    }),
  approvePayment: (
    id: string,
    payload: { verification_record: string; qr_content_hash?: string | null; reauth_proof: string },
  ): Promise<AdminBusinessRecord> =>
    apiRequest(`/admin/businesses/${id}/payment-approval`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listDrafts: (): Promise<{ items: AdminBusinessRecord[]; recent_publishes: PublishRecord[] }> =>
    apiRequest('/admin/drafts'),
  validatePublish: (businessIds: string[]): Promise<{
    items: PublishBatchItemValidation[];
    estimated_builds: number;
    can_publish: boolean;
    requires_reauth: boolean;
  }> => apiRequest('/admin/publish/validate', { method: 'POST', body: JSON.stringify({ business_ids: businessIds }) }),
  publishBatch: (payload: {
    items: Array<{ business_id: string; expected_revision: number }>;
    idempotency_key: string;
    commit_message?: string;
    reauth_proof?: string;
  }): Promise<PublishRecord> =>
    apiRequest('/admin/publish', { method: 'POST', body: JSON.stringify(payload) }),
  getPublishStatus: (commit: string): Promise<PublishRecord> => apiRequest(`/admin/publish/${commit}`),
  listTags: (business: string): Promise<{items: TapTag[]}> => apiRequest(`/admin/businesses/${business}/tags`),
  registerTag: (business: string, data: Pick<TapTag,'label'|'product'|'chip'|'capacity'|'placement'|'notes'|'unit_cost_inr'> & {requestId:string}): Promise<TapTag> =>
    apiRequest(`/admin/businesses/${business}/tags`, {method:'POST',body:JSON.stringify(data)}),
  changeTag: (tag: TapTag, action: TagAction, observed?: string): Promise<TapTag> =>
    apiRequest(`/admin/businesses/${tag.business_id}/tags/${tag.id}`, {
      method:'PATCH',body:JSON.stringify({action,revision:tag.revision,observed}),
    }),
  getAnalyticsSummary: (from: string, to: string, eventType?: string, source?: AccessSource): Promise<AnalyticsSummaryResponse> => {
    const sp = new URLSearchParams({ from, to });
    if (source) sp.set('source', source);
    if (eventType) sp.set('eventType', eventType);
    return apiRequest(`/admin/analytics/summary?${sp.toString()}`);
  },
  getAnalyticsBusinesses: (from: string, to: string, source?: AccessSource): Promise<{ items: AnalyticsBusinessRow[] }> =>
    apiRequest(`/admin/analytics/businesses?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${source ? '&source=' + source : ''}`),
  getAnalyticsBusinessDetail: (id: string, from: string, to: string, source?: AccessSource): Promise<AnalyticsBusinessDetail> =>
    apiRequest(`/admin/analytics/businesses/${id}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${source ? '&source=' + source : ''}`),
  getAnalyticsExportUrl: (from: string, to: string, businessId?: string, source?: AccessSource): string => {
    const sp = new URLSearchParams({ from, to });
    if (businessId) sp.set('businessId', businessId);
    if (source) sp.set('source',source);
    return `/api/v1/admin/analytics/export?${sp.toString()}`;
  },
  getSettings: (): Promise<AdminSettingsInfo> => apiRequest('/admin/settings'),
};
