import fs from 'fs';
import path from 'path';
import { SCHEMA_VERSION } from '../src/shared/constants';
import {
  BusinessProfileSchema,
  PrivateBusinessMetadataSchema,
  PublicJsonSchema,
} from '../src/shared/schemas';
import type {
  AdminBusinessRecord,
  BusinessProfile,
  PrivateBusinessMetadata,
  PublicBusinessJson,
  PublishBatchItemValidation,
  PublishRecord,
} from '../src/shared/types';
import {
  buildPublicBusinessOutput,
  computePaymentFingerprint,
  meetsWcagAA,
  sha256Hex,
} from '../src/shared/utils';
import {
  evaluateBusinessRecord,
  StorageConflictError,
  StorageValidationError,
  summarizeDiff,
  type CreateBusinessInput,
  type StagedAssetInput,
  type StorageAdapter,
} from '../worker/src/storage';

function safeResolveInside(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new StorageValidationError('Path traversal detected');
  }
  return resolvedTarget;
}

export class LocalFilesystemStorageAdapter implements StorageAdapter {
  readonly mode = 'local' as const;
  private readonly publicBusinessesDir: string;
  private readonly publicAssetsDir: string;
  private readonly adminBusinessesDir: string;
  private readonly adminDraftsDir: string;
  private readonly adminRetainedDir: string;
  private readonly publishHistoryPath: string;
  private readonly adminClaimPath: string;

  constructor(private readonly rootDir: string) {
    this.publicBusinessesDir = path.resolve(rootDir, 'public/businesses');
    this.publicAssetsDir = path.resolve(rootDir, 'public/assets/businesses');
    this.adminBusinessesDir = path.resolve(rootDir, 'admin-data/businesses');
    this.adminDraftsDir = path.resolve(rootDir, 'admin-data/drafts');
    this.adminRetainedDir = path.resolve(rootDir, 'admin-data/retained');
    this.publishHistoryPath = path.resolve(rootDir, 'admin-data/publish-history.json');
    this.adminClaimPath = path.resolve(rootDir, 'admin-data/.admin-claim.json');

    for (const dir of [
      this.publicBusinessesDir,
      this.publicAssetsDir,
      this.adminBusinessesDir,
      this.adminDraftsDir,
      this.adminRetainedDir,
    ]) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private readJsonFile<T>(filePath: string): T | null {
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
    } catch {
      return null;
    }
  }

  private writeJsonAtomic(filePath: string, data: unknown): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
    fs.renameSync(tmp, filePath);
  }

  async getLocalAdminOverride(): Promise<{ username: string; passwordHash: string } | null> {
    const data = this.readJsonFile<{ username?: string; passwordHash?: string }>(this.adminClaimPath);
    if (data?.username && data?.passwordHash) {
      return { username: data.username, passwordHash: data.passwordHash };
    }
    return null;
  }

  async setLocalAdminOverride(username: string, passwordHash: string): Promise<void> {
    this.writeJsonAtomic(this.adminClaimPath, {
      username,
      passwordHash,
      claimedAt: new Date().toISOString(),
    });
  }

  private collectAllBusinessIds(): string[] {
    const ids = new Set<string>();
    for (const dir of [this.publicBusinessesDir, this.adminBusinessesDir, this.adminDraftsDir]) {
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir)) {
        const m = file.match(/^([0-9a-f-]{36})(?:\.meta)?\.json$/);
        if (m?.[1]) ids.add(m[1]);
      }
    }
    return Array.from(ids);
  }

  async listBusinesses(): Promise<AdminBusinessRecord[]> {
    const ids = this.collectAllBusinessIds();
    const records: AdminBusinessRecord[] = [];
    for (const id of ids) {
      const rec = await this.getBusiness(id);
      if (rec) records.push(rec);
    }
    return records;
  }

  async getBusiness(id: string): Promise<AdminBusinessRecord | null> {
    const pubPath = safeResolveInside(this.publicBusinessesDir, `${id}.json`);
    const draftPath = safeResolveInside(this.adminDraftsDir, `${id}.json`);
    const metaPath = safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`);

    const pubRaw = this.readJsonFile<unknown>(pubPath);
    const draftRaw = this.readJsonFile<unknown>(draftPath);
    const metaRaw = this.readJsonFile<unknown>(metaPath);

    if (!pubRaw && !draftRaw && !metaRaw) return null;

    const published = pubRaw && PublicJsonSchema.safeParse(pubRaw).success ? (pubRaw as PublicBusinessJson) : null;
    const draft = draftRaw && BusinessProfileSchema.safeParse(draftRaw).success ? (draftRaw as BusinessProfile) : null;
    const metaParsed = PrivateBusinessMetadataSchema.safeParse(metaRaw ?? { business_id: id });
    const metadata: PrivateBusinessMetadata = metaParsed.success
      ? metaParsed.data
      : PrivateBusinessMetadataSchema.parse({ business_id: id });

    return evaluateBusinessRecord(draft, published, metadata);
  }

  async createBusiness(input: CreateBusinessInput): Promise<AdminBusinessRecord> {
    const existingIds = new Set(this.collectAllBusinessIds());
    let id = crypto.randomUUID().toLowerCase();
    while (existingIds.has(id)) {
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

    this.writeJsonAtomic(safeResolveInside(this.adminDraftsDir, `${id}.json`), profile);
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), metadata);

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

    this.writeJsonAtomic(safeResolveInside(this.adminDraftsDir, `${id}.json`), nextProfile);
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return evaluateBusinessRecord(nextProfile, existing.published, nextMeta);
  }

  async stageAsset(id: string, asset: StagedAssetInput): Promise<{ asset_url: string; content_hash: string }> {
    const fileName = `${asset.contentHash.slice(0, 24)}.${asset.ext}`;
    const targetDir = safeResolveInside(this.publicAssetsDir, id);
    fs.mkdirSync(targetDir, { recursive: true });
    const targetFile = safeResolveInside(targetDir, fileName);
    fs.writeFileSync(targetFile, asset.bytes);
    return {
      asset_url: `/assets/businesses/${id}/${fileName}`,
      content_hash: asset.contentHash,
    };
  }

  async readStagedCover(id: string, filename: string): Promise<Uint8Array | null> {
    const file = safeResolveInside(this.publicAssetsDir, id, filename);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }

  async discardDraft(id: string): Promise<{ discarded: boolean }> {
    const existing = await this.getBusiness(id);
    if (!existing) return { discarded: false };
    const draftPath = safeResolveInside(this.adminDraftsDir, `${id}.json`);
    if (fs.existsSync(draftPath)) {
      fs.unlinkSync(draftPath);
    }
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: false,
      intended_action: 'none',
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: existing.published ? 'live' : 'draft',
    };
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return { discarded: true };
  }

  async stageDeactivate(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const base = existing.draft ?? (existing.published && 'theme' in existing.published ? existing.published : null);
    if (!base) throw new StorageValidationError('No active configuration found to deactivate');
    const now = new Date().toISOString();

    // Retain full approved config privately for future restore
    this.writeJsonAtomic(safeResolveInside(this.adminRetainedDir, `${id}.json`), base);

    const nextProfile: BusinessProfile = { ...base, status: 'inactive', updated_at: now };
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      has_pending_draft: true,
      intended_action: 'deactivate',
      draft_revision: existing.metadata.draft_revision + 1,
      deployment_state: 'draft',
    };

    this.writeJsonAtomic(safeResolveInside(this.adminDraftsDir, `${id}.json`), nextProfile);
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return evaluateBusinessRecord(nextProfile, existing.published, nextMeta);
  }

  async stageRestore(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const retained = this.readJsonFile<BusinessProfile>(safeResolveInside(this.adminRetainedDir, `${id}.json`));
    if (!retained) throw new StorageValidationError('No retained approved config available for restore');

    const now = new Date().toISOString();
    const restored: BusinessProfile = {
      ...retained,
      status: 'active',
      // Force payment reapproval after restoration
      payment: { ...retained.payment, enabled: false },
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

    this.writeJsonAtomic(safeResolveInside(this.adminDraftsDir, `${id}.json`), restored);
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return evaluateBusinessRecord(restored, existing.published, nextMeta);
  }

  async stageRetire(id: string): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const base = existing.draft ?? (existing.published && 'theme' in existing.published ? existing.published : null);
    const now = new Date().toISOString();

    const retiredProfile: BusinessProfile = base
      ? {
          ...base,
          status: 'retired',
          payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
          updated_at: now,
        }
      : {
          schema_version: 1,
          business_id: id,
          status: 'retired',
          business_name:
            existing.published && 'business_name' in existing.published && existing.published.business_name
              ? existing.published.business_name
              : 'Retired Business',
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

    this.writeJsonAtomic(safeResolveInside(this.adminDraftsDir, `${id}.json`), retiredProfile);
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return evaluateBusinessRecord(retiredProfile, existing.published, nextMeta);
  }

  async recordPaymentApproval(id: string, verificationRecord: string, qrContentHash: string | null): Promise<AdminBusinessRecord> {
    const existing = await this.getBusiness(id);
    if (!existing) throw new StorageValidationError('Business not found');
    const targetProfile =
      existing.draft ?? (existing.published && 'theme' in existing.published ? existing.published : null);
    if (!targetProfile) throw new StorageValidationError('Profile configuration missing');

    const fp = await computePaymentFingerprint(targetProfile.payment, qrContentHash);
    const nextMeta: PrivateBusinessMetadata = {
      ...existing.metadata,
      verification_record: verificationRecord,
      qr_content_hash: qrContentHash,
      verified_payment_fingerprint: fp,
      approval_timestamp: new Date().toISOString(),
    };
    this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${id}.meta.json`), nextMeta);
    return evaluateBusinessRecord(existing.draft, existing.published, nextMeta);
  }

  async listDrafts(): Promise<AdminBusinessRecord[]> {
    const all = await this.listBusinesses();
    return all.filter((r) => r.metadata.has_pending_draft && r.draft !== null);
  }

  async validatePublish(businessIds: string[]) {
    const items: PublishBatchItemValidation[] = [];
    let requiresReauth = false;

    for (const id of businessIds) {
      const rec = await this.getBusiness(id);
      if (!rec || !rec.draft) {
        items.push({
          business_id: id,
          business_name: id,
          intended_action: 'none',
          draft_revision: 0,
          valid: false,
          errors: ['No pending draft found'],
          payment_verified: false,
          requires_reauth: false,
          diff_summary: [],
        });
        continue;
      }

      if (rec.metadata.intended_action === 'retire' || rec.draft.payment.enabled) {
        requiresReauth = true;
      }

      const contrastOk =
        rec.draft.status !== 'active' ||
        meetsWcagAA(rec.draft.theme.font_color, rec.draft.theme.background_color);

      items.push({
        business_id: id,
        business_name: rec.draft.business_name,
        intended_action: rec.metadata.intended_action,
        draft_revision: rec.metadata.draft_revision,
        valid: rec.validation_errors.length === 0 && contrastOk,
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
    const history = await this.listPublishHistory();
    const existingIdempotent = history.find((h) => h.idempotency_key === idempotencyKey);
    if (existingIdempotent) {
      return existingIdempotent;
    }

    const validation = await this.validatePublish(items.map((i) => i.business_id));
    if (!validation.can_publish) {
      throw new StorageValidationError('One or more selected drafts failed validation');
    }

    const loaded: AdminBusinessRecord[] = [];
    for (const item of items) {
      const rec = await this.getBusiness(item.business_id);
      if (!rec || !rec.draft) throw new StorageValidationError(`Draft missing for ${item.business_id}`);
      if (rec.metadata.draft_revision !== item.expected_revision) {
        throw new StorageConflictError(`Draft changed concurrently for ${rec.draft.business_name}`);
      }
      loaded.push(rec);
    }

    const now = new Date().toISOString();
    const commitSha = (await sha256Hex(`${idempotencyKey}:${now}`)).slice(0, 40);

    for (const rec of loaded) {
      const draft = rec.draft!;
      const pubOutput = buildPublicBusinessOutput(draft);
      const pubPath = safeResolveInside(this.publicBusinessesDir, `${rec.business_id}.json`);
      this.writeJsonAtomic(pubPath, pubOutput);

      // Retain full config if active so deactivate->restore works
      if (draft.status === 'active') {
        this.writeJsonAtomic(safeResolveInside(this.adminRetainedDir, `${rec.business_id}.json`), draft);
      }

      const draftPath = safeResolveInside(this.adminDraftsDir, `${rec.business_id}.json`);
      if (fs.existsSync(draftPath)) {
        fs.unlinkSync(draftPath);
      }

      const nextMeta: PrivateBusinessMetadata = {
        ...rec.metadata,
        has_pending_draft: false,
        intended_action: 'none',
        baseline_sha: commitSha.slice(0, 12),
        last_published_commit: commitSha,
        last_published_at: now,
        deployment_state: 'live',
      };
      this.writeJsonAtomic(safeResolveInside(this.adminBusinessesDir, `${rec.business_id}.meta.json`), nextMeta);
    }

    const publishRecord: PublishRecord = {
      commit_sha: commitSha,
      idempotency_key: idempotencyKey,
      business_ids: items.map((i) => i.business_id),
      state: 'live',
      created_at: now,
      updated_at: now,
      commit_message: commitMessage || `publish: ${items.length} business profile(s)`,
      verified_urls: items.map((i) => `/businesses/${i.business_id}.json`),
    };

    const updatedHistory = [publishRecord, ...history].slice(0, 100);
    this.writeJsonAtomic(this.publishHistoryPath, updatedHistory);
    return publishRecord;
  }

  async getPublishStatus(commitSha: string): Promise<PublishRecord | null> {
    const history = await this.listPublishHistory();
    return history.find((h) => h.commit_sha === commitSha) ?? null;
  }

  async listPublishHistory(): Promise<PublishRecord[]> {
    const list = this.readJsonFile<PublishRecord[]>(this.publishHistoryPath);
    return Array.isArray(list) ? list : [];
  }

  async isPublishedBusinessValidForTelemetry(id: string, linkId?: string): Promise<boolean> {
    const pubPath = safeResolveInside(this.publicBusinessesDir, `${id}.json`);
    const raw = this.readJsonFile<unknown>(pubPath);
    if (!raw) return false;
    const parsed = PublicJsonSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== 'active') return false;
    if (linkId && !parsed.data.links.some((l) => l.id === linkId)) return false;
    return true;
  }
}
