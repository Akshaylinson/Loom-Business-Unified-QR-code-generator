import { SCHEMA_VERSION } from '../../src/shared/constants';
import type {
  AdminBusinessRecord,
  BusinessProfile,
  PrivateBusinessMetadata,
  PublicBusinessJson,
  PublishBatchItemValidation,
  PublishRecord,
} from '../../src/shared/types';
import {
  BusinessProfileSchema,
  PrivateBusinessMetadataSchema,
  PublicJsonSchema,
} from '../../src/shared/schemas';
import {
  buildPublicBusinessOutput,
  computePaymentFingerprint,
  meetsWcagAA,
} from '../../src/shared/utils';
import {
  evaluateBusinessRecord,
  StorageConflictError,
  StorageValidationError,
  summarizeDiff,
  type CreateBusinessInput,
  type StagedAssetInput,
  type StorageAdapter,
} from './storage';

export interface GitHubEnvConfig {
  token: string;
  owner: string;
  repo: string;
  productionBranch: string;
  draftBranch: string;
  publicOrigin: string;
  pagesRepo?: string; // e.g. "Akshaylinson/Loom-Business-Unified-QR-code-generator"
  cfAccountId?: string;
  cfPagesProject?: string;
  cfApiToken?: string;
}

interface GitTreeEntry {
  path: string;
  mode: '100644';
  type: 'blob';
  sha: string | null;
}

export class GitHubStorageAdapter implements StorageAdapter {
  readonly mode = 'github' as const;
  private listCache: { expiresAt: number; records: AdminBusinessRecord[] } | null = null;
  private telemetryCache = new Map<string, { active: boolean; linkIds: Set<string>; expiresAt: number }>();

  constructor(private readonly cfg: GitHubEnvConfig) {}

  private async ghFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`https://api.github.com/repos/${this.cfg.owner}/${this.cfg.repo}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Loom-Admin-Worker/1.0',
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 409 || res.status === 422) {
      throw new StorageConflictError('Git repository reference changed concurrently. Reload and retry.');
    }
    if (res.status === 429 || res.status === 403) {
      const retryAfter = res.headers.get('retry-after');
      throw new Error(`GitHub rate limit or access error${retryAfter ? ` (retry after ${retryAfter}s)` : ''}`);
    }
    if (!res.ok) {
      throw new Error(`GitHub API error (${res.status})`);
    }
    return (await res.json()) as T;
  }

  private async getBranchHeadSha(branch: string): Promise<string> {
    const ref = await this.ghFetch<{ object: { sha: string } }>(`/git/ref/heads/${encodeURIComponent(branch)}`);
    return ref.object.sha;
  }

  private async getCommitTreeSha(commitSha: string): Promise<string> {
    const commit = await this.ghFetch<{ tree: { sha: string } }>(`/git/commits/${commitSha}`);
    return commit.tree.sha;
  }

  private async listTreePaths(branch: string): Promise<Map<string, string>> {
    const headSha = await this.getBranchHeadSha(branch);
    const tree = await this.ghFetch<{ truncated: boolean; tree: Array<{ path: string; type: string; sha: string }> }>(
      `/git/trees/${headSha}?recursive=1`,
    );
    const map = new Map<string, string>();
    for (const item of tree.tree) {
      if (item.type === 'blob') {
        map.set(item.path, item.sha);
      }
    }
    return map;
  }

  private async readJsonBlob<T>(sha: string): Promise<T | null> {
    const blob = await this.ghFetch<{ content: string; encoding: string }>(`/git/blobs/${sha}`);
    if (blob.encoding !== 'base64') return null;
    const raw = atob(blob.content.replace(/\s+/g, ''));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  }

  private async createBlob(content: string | Uint8Array): Promise<string> {
    let base64: string;
    if (typeof content === 'string') {
      const bytes = new TextEncoder().encode(content);
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      base64 = btoa(bin);
    } else {
      let bin = '';
      for (const b of content) bin += String.fromCharCode(b);
      base64 = btoa(bin);
    }
    const res = await this.ghFetch<{ sha: string }>('/git/blobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: base64, encoding: 'base64' }),
    });
    return res.sha;
  }

  private async commitFilesToBranch(
    branch: string,
    message: string,
    updates: Array<{ path: string; content: string | Uint8Array | null }>,
  ): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const headSha = await this.getBranchHeadSha(branch);
      const baseTreeSha = await this.getCommitTreeSha(headSha);
      const treeEntries: GitTreeEntry[] = [];
      for (const u of updates) {
        if (u.content === null) {
          treeEntries.push({ path: u.path, mode: '100644', type: 'blob', sha: null });
        } else {
          const sha = await this.createBlob(u.content);
          treeEntries.push({ path: u.path, mode: '100644', type: 'blob', sha });
        }
      }
      const tree = await this.ghFetch<{ sha: string }>('/git/trees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
      });
      const commit = await this.ghFetch<{ sha: string }>('/git/commits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, tree: tree.sha, parents: [headSha] }),
      });
      try {
        await this.ghFetch(`/git/refs/heads/${encodeURIComponent(branch)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: commit.sha, force: false }),
        });
        this.listCache = null;
        return commit.sha;
      } catch (err) {
        if (err instanceof StorageConflictError && attempt === 0) {
          continue;
        }
        throw err;
      }
    }
    throw new StorageConflictError('Failed to update branch after retry');
  }

  async getLocalAdminOverride(): Promise<null> {
    return null;
  }
  async setLocalAdminOverride(): Promise<void> {
    throw new Error('Production environment requires ADMIN_PASSWORD_HASH secret');
  }

  async listBusinesses(): Promise<AdminBusinessRecord[]> {
    if (this.listCache && this.listCache.expiresAt > Date.now()) {
      return this.listCache.records;
    }
    const [prodTree, draftTree] = await Promise.all([
      this.listTreePaths(this.cfg.productionBranch),
      this.listTreePaths(this.cfg.draftBranch),
    ]);

    const ids = new Set<string>();
    for (const p of [...prodTree.keys(), ...draftTree.keys()]) {
      const m = p.match(/(?:public\/businesses|admin-data\/drafts|admin-data\/businesses)\/([0-9a-f-]{36})(?:\.meta)?\.json$/);
      if (m?.[1]) ids.add(m[1]);
    }

    const records: AdminBusinessRecord[] = [];
    for (const id of ids) {
      const draftSha = draftTree.get(`admin-data/drafts/${id}.json`);
      const prodSha = prodTree.get(`public/businesses/${id}.json`);
      const metaSha = draftTree.get(`admin-data/businesses/${id}.meta.json`) ?? prodTree.get(`admin-data/businesses/${id}.meta.json`);

      const [draftRaw, prodRaw, metaRaw] = await Promise.all([
        draftSha ? this.readJsonBlob<unknown>(draftSha) : null,
        prodSha ? this.readJsonBlob<unknown>(prodSha) : null,
        metaSha ? this.readJsonBlob<unknown>(metaSha) : null,
      ]);

      const draft = draftRaw && BusinessProfileSchema.safeParse(draftRaw).success ? (draftRaw as BusinessProfile) : null;
      const published = prodRaw && PublicJsonSchema.safeParse(prodRaw).success ? (prodRaw as PublicBusinessJson) : null;
      const metaParsed = PrivateBusinessMetadataSchema.safeParse(metaRaw ?? { business_id: id });
      const metadata: PrivateBusinessMetadata = metaParsed.success
        ? metaParsed.data
        : PrivateBusinessMetadataSchema.parse({ business_id: id });

      records.push(await evaluateBusinessRecord(draft, published, metadata));
    }

    this.listCache = { expiresAt: Date.now() + 15_000, records };
    return records;
  }

  async getBusiness(id: string): Promise<AdminBusinessRecord | null> {
    const all = await this.listBusinesses();
    return all.find((r) => r.business_id === id) ?? null;
  }

  async createBusiness(input: CreateBusinessInput): Promise<AdminBusinessRecord> {
    const existing = await this.listBusinesses();
    let id = crypto.randomUUID().toLowerCase();
    const used = new Set(existing.map((r) => r.business_id));
    while (used.has(id)) {
      id = crypto.randomUUID().toLowerCase();
    }
    const now = new Date().toISOString();
    const profile: BusinessProfile = {
      schema_version: SCHEMA_VERSION,
      business_id: id,
      status: 'active',
      business_name: input.business_name,
      category: input.category ?? null,
      tagline: input.tagline ?? null,
      description: null,
      logo_url: null,
      contact: { phone: null, email: null, whatsapp: null, address: null, location_url: null, opening_hours: null },
      theme: { background_color: '#FFFFFF', font_color: '#0F172A', font_family: 'Plus Jakarta Sans' },
      links: [],
      payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
      created_at: now,
      updated_at: now,
    };
    const metadata: PrivateBusinessMetadata = PrivateBusinessMetadataSchema.parse({
      business_id: id,
      owner_name: input.owner_name ?? null,
      owner_contact: input.owner_contact ?? null,
      onboarding_date: now.slice(0, 10),
      intended_action: 'create',
      has_pending_draft: true,
      draft_revision: 1,
      deployment_state: 'draft',
    });

    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: create ${id}`, [
      { path: `admin-data/drafts/${id}.json`, content: JSON.stringify(profile, null, 2) },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(metadata, null, 2) },
    ]);
    return evaluateBusinessRecord(profile, null, metadata);
  }

  async saveDraft(
    id: string,
    profile: BusinessProfile,
    metadataPatch: Partial<PrivateBusinessMetadata> | undefined,
    expectedRevision: number,
  ): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    if (existing.metadata.draft_revision !== expectedRevision) {
      throw new StorageConflictError('Draft revision mismatch. Reload latest draft before saving.');
    }

    const now = new Date().toISOString();
    const nextProfile: BusinessProfile = { ...profile, business_id: id, updated_at: now };
    const nextMeta: PrivateBusinessMetadata = PrivateBusinessMetadataSchema.parse({
      ...existing.metadata,
      ...metadataPatch,
      business_id: id,
      has_pending_draft: true,
      intended_action: existing.published ? 'update' : 'create',
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: 'draft',
    });

    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: update ${id} rev ${nextMeta.draft_revision}`, [
      { path: `admin-data/drafts/${id}.json`, content: JSON.stringify(nextProfile, null, 2) },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return evaluateBusinessRecord(nextProfile, existing.published, nextMeta);
  }

  async stageAsset(id: string, asset: StagedAssetInput): Promise<{ asset_url: string; content_hash: string }> {
    const assetPath = `public/assets/businesses/${id}/${asset.contentHash.slice(0, 24)}.${asset.ext}`;
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: stage ${asset.kind} asset for ${id}`, [
      { path: assetPath, content: asset.bytes },
    ]);
    return {
      asset_url: `/assets/businesses/${id}/${asset.contentHash.slice(0, 24)}.${asset.ext}`,
      content_hash: asset.contentHash,
    };
  }

  async discardDraft(id: string): Promise<{ discarded: boolean }> {
    const existing = await this.getBusiness(id);
    if (!existing) return { discarded: false };
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: false,
      intended_action: 'none',
      draft_revision: existing.metadata.draft_revision + 1,
    };
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: discard ${id}`, [
      { path: `admin-data/drafts/${id}.json`, content: null },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return { discarded: true };
  }

  async stageDeactivate(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const base = existing.draft ?? (existing.published && 'theme' in existing.published ? existing.published : null);
    if (!base) throw new StorageValidationError('No active configuration found to deactivate');
    const now = new Date().toISOString();
    const nextProfile: BusinessProfile = { ...base, status: 'inactive', updated_at: now };
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: true,
      intended_action: 'deactivate',
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: 'draft',
    };
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: deactivate ${id}`, [
      { path: `admin-data/drafts/${id}.json`, content: JSON.stringify(nextProfile, null, 2) },
      { path: `admin-data/retained/${id}.json`, content: JSON.stringify(base, null, 2) },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return evaluateBusinessRecord(nextProfile, existing.published, nextMeta);
  }

  async stageRestore(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const draftTree = await this.listTreePaths(this.cfg.draftBranch);
    const retainedSha = draftTree.get(`admin-data/retained/${id}.json`);
    const retained = retainedSha ? await this.readJsonBlob<BusinessProfile>(retainedSha) : null;
    if (!retained) throw new StorageValidationError('No retained configuration available for restore');
    const now = new Date().toISOString();
    const restored: BusinessProfile = {
      ...retained,
      status: 'active',
      payment: { ...retained.payment, enabled: false }, // Requires explicit payment reapproval
      updated_at: now,
    };
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: true,
      intended_action: 'restore',
      verified_payment_fingerprint: null,
      approval_timestamp: null,
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: 'draft',
    };
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: restore ${id}`, [
      { path: `admin-data/drafts/${id}.json`, content: JSON.stringify(restored, null, 2) },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return evaluateBusinessRecord(restored, existing.published, nextMeta);
  }

  async stageRetire(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const base = existing.draft ?? (existing.published && 'theme' in existing.published ? existing.published : null);
    const now = new Date().toISOString();
    const retiredProfile: BusinessProfile = base
      ? { ...base, status: 'retired', payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null }, updated_at: now }
      : {
          schema_version: 1,
          business_id: id,
          status: 'retired',
          business_name: existing.published && 'business_name' in existing.published && existing.published.business_name ? existing.published.business_name : 'Retired Business',
          category: null,
          tagline: null,
          description: null,
          logo_url: null,
          contact: { phone: null, email: null, whatsapp: null, address: null, location_url: null, opening_hours: null },
          theme: { background_color: '#FFFFFF', font_color: '#0F172A', font_family: 'Plus Jakarta Sans' },
          links: [],
          payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
          created_at: now,
          updated_at: now,
        };
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: true,
      intended_action: 'retire',
      verified_payment_fingerprint: null,
      approval_timestamp: null,
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: 'draft',
    };
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: retire ${id}`, [
      { path: `admin-data/drafts/${id}.json`, content: JSON.stringify(retiredProfile, null, 2) },
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return evaluateBusinessRecord(retiredProfile, existing.published, nextMeta);
  }

  async recordPaymentApproval(id: string, verificationRecord: string, qrContentHash: string | null): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing || !existing.draft) throw new StorageValidationError('Save a draft before approving payment');
    const fp = await computePaymentFingerprint(existing.draft.payment, qrContentHash);
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      verification_record: verificationRecord,
      qr_content_hash: qrContentHash,
      verified_payment_fingerprint: fp,
      approval_timestamp: new Date().toISOString(),
      draft_revision: existing.metadata.draft_revision + 1,
    };
    await this.commitFilesToBranch(this.cfg.draftBranch, `draft: approve payment for ${id}`, [
      { path: `admin-data/businesses/${id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) },
    ]);
    return evaluateBusinessRecord(existing.draft, existing.published, nextMeta);
  }

  async listDrafts(): Promise<AdminBusinessRecord[]> {
    const all = await this.listBusinesses();
    return all.filter((r) => r.metadata.has_pending_draft && r.draft !== null);
  }

  async validatePublish(businessIds: string[]) {
    const all = await this.listBusinesses();
    const map = new Map(all.map((r) => [r.business_id, r]));
    const items: PublishBatchItemValidation[] = [];
    let requiresReauth = false;

    for (const id of businessIds) {
      const rec = map.get(id);
      if (!rec || !rec.draft) {
        items.push({
          business_id: id,
          business_name: id,
          intended_action: 'none',
          draft_revision: 0,
          valid: false,
          errors: ['No pending draft found for business'],
          payment_verified: false,
          requires_reauth: false,
          diff_summary: [],
        });
        continue;
      }
      if (rec.metadata.intended_action === 'retire' || rec.draft.payment.enabled) {
        requiresReauth = true;
      }
      items.push({
        business_id: id,
        business_name: rec.draft.business_name,
        intended_action: rec.metadata.intended_action,
        draft_revision: rec.metadata.draft_revision,
        valid: rec.validation_errors.length === 0 && (rec.draft.status !== 'active' || meetsWcagAA(rec.draft.theme.font_color, rec.draft.theme.background_color)),
        errors: rec.validation_errors,
        payment_verified: rec.payment_verified,
        requires_reauth: rec.metadata.intended_action === 'retire' || rec.draft.payment.enabled,
        diff_summary: summarizeDiff(rec.published, rec.draft, rec.metadata.intended_action),
      });
    }

    return {
      items,
      estimated_builds: items.some((i) => i.valid) ? 1 : 0,
      can_publish: items.length > 0 && items.every((i) => i.valid),
      requires_reauth: requiresReauth,
    };
  }

  async publishBatch(
    items: Array<{ business_id: string; expected_revision: number }>,
    idempotencyKey: string,
    commitMessage?: string,
  ): Promise<PublishRecord> {
    const validation = await this.validatePublish(items.map((i) => i.business_id));
    if (!validation.can_publish) {
      throw new StorageValidationError('Batch validation failed');
    }
    const all = await this.listBusinesses();
    const map = new Map(all.map((r) => [r.business_id, r]));
    const prodUpdates: Array<{ path: string; content: string | Uint8Array | null }> = [];
    const draftUpdates: Array<{ path: string; content: string | Uint8Array | null }> = [];

    for (const item of items) {
      const rec = map.get(item.business_id);
      if (!rec || !rec.draft) throw new StorageValidationError(`Draft missing for ${item.business_id}`);
      if (rec.metadata.draft_revision !== item.expected_revision) {
        throw new StorageConflictError(`Revision changed concurrently for ${rec.draft.business_name}`);
      }
      const pubJson = buildPublicBusinessOutput(rec.draft);
      prodUpdates.push({ path: `public/businesses/${rec.business_id}.json`, content: JSON.stringify(pubJson, null, 2) });
      const nextMeta: PrivateBusinessMetadata = {
        ...rec.metadata,
        has_pending_draft: false,
        intended_action: 'none',
        last_published_at: new Date().toISOString(),
        deployment_state: 'committed',
      };
      draftUpdates.push({ path: `admin-data/businesses/${rec.business_id}.meta.json`, content: JSON.stringify(nextMeta, null, 2) });
      draftUpdates.push({ path: `admin-data/drafts/${rec.business_id}.json`, content: null });
    }

    const msg = commitMessage || `publish: ${items.length} business profile(s) [${idempotencyKey.slice(0, 12)}]`;
    const commitSha = await this.commitFilesToBranch(this.cfg.productionBranch, msg, prodUpdates);
    await this.commitFilesToBranch(this.cfg.draftBranch, `reconcile drafts after ${commitSha.slice(0, 7)}`, draftUpdates);

    // Trigger sync workflow in the Pages code repo so Cloudflare Pages rebuilds
    await this.triggerPagesSync(commitSha).catch(() => { /* non-fatal */ });

    const record: PublishRecord = {
      commit_sha: commitSha,
      idempotency_key: idempotencyKey,
      business_ids: items.map((i) => i.business_id),
      state: 'deploying',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      commit_message: msg,
    };
    return record;
  }

  private async triggerPagesSync(commitSha: string): Promise<void> {
    if (!this.cfg.pagesRepo) return;
    await fetch(`https://api.github.com/repos/${this.cfg.pagesRepo}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Loom-Admin-Worker/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ event_type: 'data-published', client_payload: { commit_sha: commitSha } }),
    });
  }

  async getPublishStatus(commitSha: string): Promise<PublishRecord | null> {
    if (this.cfg.cfAccountId && this.cfg.cfPagesProject && this.cfg.cfApiToken) {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${this.cfg.cfAccountId}/pages/projects/${this.cfg.cfPagesProject}/deployments`,
        { headers: { Authorization: `Bearer ${this.cfg.cfApiToken}` } },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          result?: Array<{
            id: string;
            environment: string;
            url: string;
            latest_stage?: { name: string; status: string };
            deployment_trigger?: { metadata?: { commit_hash?: string } };
          }>;
        };
        const match = json.result?.find(
          (d) => d.environment === 'production' && d.deployment_trigger?.metadata?.commit_hash === commitSha,
        );
        if (match) {
          const stageStatus = match.latest_stage?.status;
          const stageName = match.latest_stage?.name;
          const state =
            stageStatus === 'failure'
              ? 'deployment_failed'
              : stageName === 'deploy' && stageStatus === 'success'
              ? 'live'
              : 'deploying';
          return {
            commit_sha: commitSha,
            idempotency_key: commitSha,
            business_ids: [],
            state,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            commit_message: 'Cloudflare Pages production deployment',
            deployment_id: match.id,
            deployment_url: match.url,
          };
        }
      }
    }
    return {
      commit_sha: commitSha,
      idempotency_key: commitSha,
      business_ids: [],
      state: 'committed',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      commit_message: 'Committed to production branch',
    };
  }

  async listPublishHistory(): Promise<PublishRecord[]> {
    return [];
  }

  async isPublishedBusinessValidForTelemetry(id: string, linkId?: string): Promise<boolean> {
    const cached = this.telemetryCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.active && (!linkId || cached.linkIds.has(linkId));
    }
    try {
      const res = await fetch(`${this.cfg.publicOrigin.replace(/\/+$/, '')}/businesses/${id}.json`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return false;
      const parsed = PublicJsonSchema.safeParse(await res.json());
      if (!parsed.success || parsed.data.status !== 'active') {
        this.telemetryCache.set(id, { active: false, linkIds: new Set(), expiresAt: Date.now() + 60_000 });
        return false;
      }
      const linkIds = new Set(parsed.data.links.map((l) => l.id));
      this.telemetryCache.set(id, { active: true, linkIds, expiresAt: Date.now() + 60_000 });
      return !linkId || linkIds.has(linkId);
    } catch {
      return false;
    }
  }
}
