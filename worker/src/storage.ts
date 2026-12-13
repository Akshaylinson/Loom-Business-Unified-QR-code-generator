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
} from '../../src/shared/schemas';
import {
  buildPublicBusinessOutput,
  computePaymentFingerprint,
  meetsWcagAA,
} from '../../src/shared/utils';

export interface AdminCredentialConfig {
  configuredInEnv: boolean;
  username: string;
  passwordHash: string | null;
}

export interface CreateBusinessInput {
  business_name: string;
  category?: string | null;
  tagline?: string | null;
  owner_name?: string | null;
  owner_contact?: string | null;
}

export interface StagedAssetInput {
  kind: 'logo' | 'cover' | 'payment_qr';
  bytes: Uint8Array;
  ext: 'png' | 'webp';
  contentHash: string;
  qrContentHash?: string | null;
}

export interface StorageAdapter {
  mode: 'github' | 'local';
  getLocalAdminOverride(): Promise<{ username: string; passwordHash: string } | null>;
  setLocalAdminOverride(username: string, passwordHash: string): Promise<void>;
  listBusinesses(): Promise<AdminBusinessRecord[]>;
  getBusiness(id: string): Promise<AdminBusinessRecord | null>;
  createBusiness(input: CreateBusinessInput): Promise<AdminBusinessRecord>;
  saveDraft(
    id: string,
    profile: BusinessProfile,
    metadataPatch: Partial<PrivateBusinessMetadata> | undefined,
    expectedRevision: number,
  ): Promise<AdminBusinessRecord>;
  stageAsset(id: string, asset: StagedAssetInput): Promise<{ asset_url: string; content_hash: string }>;
  readStagedCover(id: string, filename: string): Promise<Uint8Array | null>;
  discardDraft(id: string): Promise<{ discarded: boolean }>;
  stageDeactivate(id: string): Promise<AdminBusinessRecord>;
  stageRestore(id: string): Promise<AdminBusinessRecord>;
  stageRetire(id: string): Promise<AdminBusinessRecord>;
  recordPaymentApproval(
    id: string,
    verificationRecord: string,
    qrContentHash: string | null,
  ): Promise<AdminBusinessRecord>;
  listDrafts(): Promise<AdminBusinessRecord[]>;
  validatePublish(businessIds: string[]): Promise<{
    items: PublishBatchItemValidation[];
    estimated_builds: number;
    can_publish: boolean;
    requires_reauth: boolean;
  }>;
  publishBatch(
    items: Array<{ business_id: string; expected_revision: number }>,
    idempotencyKey: string,
    commitMessage?: string,
  ): Promise<PublishRecord>;
  getPublishStatus(commitSha: string): Promise<PublishRecord | null>;
  listPublishHistory(): Promise<PublishRecord[]>;
  isPublishedBusinessValidForTelemetry(id: string, linkId?: string): Promise<boolean>;
}

export class StorageConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConflictError';
  }
}

export class StorageValidationError extends Error {
  constructor(message: string, public readonly details?: string[]) {
    super(message);
    this.name = 'StorageValidationError';
  }
}

export async function evaluateBusinessRecord(
  draft: BusinessProfile | null,
  published: PublicBusinessJson | null,
  metadata: PrivateBusinessMetadata,
): Promise<AdminBusinessRecord> {
  const effective = draft ?? (published && 'theme' in published ? published : null);
  const errors: string[] = [];
  let contrastOk = true;
  let paymentVerified = false;

  if (draft) {
    const parsed = BusinessProfileSchema.safeParse(draft);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${issue.path.join('.') || 'profile'}: ${issue.message}`);
      }
    }
    if (draft.status === 'active') {
      contrastOk = meetsWcagAA(draft.theme.font_color, draft.theme.background_color);
      if (!contrastOk) {
        errors.push('Hero background and font colors fail WCAG AA 4.5:1 contrast.');
      }
    }
    if (draft.payment.enabled) {
      const currentFp = await computePaymentFingerprint(draft.payment, metadata.qr_content_hash);
      paymentVerified = Boolean(
        metadata.verified_payment_fingerprint &&
          metadata.verified_payment_fingerprint === currentFp &&
          metadata.approval_timestamp,
      );
      if (!paymentVerified) {
        errors.push('Payment is enabled without current verified merchant approval.');
      }
    } else {
      paymentVerified = true;
    }
  } else if (effective) {
    if (effective.payment.enabled) {
      const currentFp = await computePaymentFingerprint(effective.payment, metadata.qr_content_hash);
      paymentVerified = Boolean(
        metadata.verified_payment_fingerprint && metadata.verified_payment_fingerprint === currentFp,
      );
    } else {
      paymentVerified = true;
    }
  }

  return {
    business_id: metadata.business_id,
    draft,
    published,
    metadata,
    payment_verified: paymentVerified,
    contrast_ok: contrastOk,
    validation_errors: errors,
  };
}

export function summarizeDiff(
  published: PublicBusinessJson | null,
  draft: BusinessProfile,
  intendedAction: PrivateBusinessMetadata['intended_action'],
): string[] {
  const diffs: string[] = [];
  if (!published) {
    diffs.push(`Create new ${draft.status} profile "${draft.business_name}"`);
    return diffs;
  }
  if (intendedAction === 'deactivate' || draft.status === 'inactive') {
    diffs.push('Replace public profile with minimal inactive tombstone (removes links, contact, payment)');
    return diffs;
  }
  if (intendedAction === 'retire' || draft.status === 'retired') {
    diffs.push('Permanently retire profile with minimal tombstone and reserve UUID');
    return diffs;
  }
  if (intendedAction === 'restore') {
    diffs.push(`Restore profile "${draft.business_name}" to active`);
  }
  if ('business_name' in published && published.business_name !== draft.business_name) {
    diffs.push(`Name: "${published.business_name}" -> "${draft.business_name}"`);
  }
  if ('theme' in published) {
    if ((published.cover_url ?? null) !== (draft.cover_url ?? null)) {
      diffs.push(draft.cover_url ? 'Cover image updated' : 'Cover image removed');
    }
    if (
      published.theme.background_color !== draft.theme.background_color ||
      published.theme.font_color !== draft.theme.font_color ||
      published.theme.font_family !== draft.theme.font_family
    ) {
      diffs.push('Hero theme or font updated');
    }
    if (JSON.stringify(published.links) !== JSON.stringify(draft.links)) {
      diffs.push(`Links updated (${draft.links.filter((l) => l.enabled).length} enabled)`);
    }
    if (JSON.stringify(published.payment) !== JSON.stringify(draft.payment)) {
      diffs.push(draft.payment.enabled ? 'Direct merchant payment updated/enabled' : 'Direct merchant payment disabled');
    }
    if (JSON.stringify(published.contact) !== JSON.stringify(draft.contact)) {
      diffs.push('Contact details updated');
    }
  }
  if (diffs.length === 0) {
    const nextPublic = buildPublicBusinessOutput(draft);
    if (JSON.stringify(published) !== JSON.stringify(nextPublic)) {
      diffs.push('Profile details updated');
    } else {
      diffs.push('Metadata or timestamp updated');
    }
  }
  return diffs;
}
