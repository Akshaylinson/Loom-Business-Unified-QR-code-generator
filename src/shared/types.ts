import type { z } from 'zod';
import type {
  AnalyticsEventSchema,
  AnalyticsQuerySchema,
  BusinessProfileSchema,
  ContactSchema,
  LinkItemSchema,
  PaymentApprovalRequestSchema,
  PaymentSchema,
  PrivateBusinessMetadataSchema,
  PublicJsonSchema,
  PublishRequestSchema,
  PublishValidateRequestSchema,
  ThemeSchema,
  TombstoneProfileSchema,
} from './schemas';
import type { PublishState } from './constants';

export type ContactInfo = z.infer<typeof ContactSchema>;
export type ThemeConfig = z.infer<typeof ThemeSchema>;
export type LinkItem = z.infer<typeof LinkItemSchema>;
export type PaymentConfig = z.infer<typeof PaymentSchema>;
export type BusinessProfile = z.infer<typeof BusinessProfileSchema>;
export type TombstoneProfile = z.infer<typeof TombstoneProfileSchema>;
export type PublicBusinessJson = z.infer<typeof PublicJsonSchema>;
export type PrivateBusinessMetadata = z.infer<typeof PrivateBusinessMetadataSchema>;
export type PaymentApprovalRequest = z.infer<typeof PaymentApprovalRequestSchema>;
export type PublishValidateRequest = z.infer<typeof PublishValidateRequestSchema>;
export type PublishRequest = z.infer<typeof PublishRequestSchema>;
export type AnalyticsEventPayload = z.infer<typeof AnalyticsEventSchema>;
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;

export interface AdminBusinessRecord {
  business_id: string;
  draft: BusinessProfile | null;
  published: PublicBusinessJson | null;
  metadata: PrivateBusinessMetadata;
  payment_verified: boolean;
  contrast_ok: boolean;
  validation_errors: string[];
}

export interface BusinessListSummary {
  business_id: string;
  business_name: string;
  category: string | null;
  status: 'active' | 'inactive' | 'retired';
  has_pending_draft: boolean;
  intended_action: PrivateBusinessMetadata['intended_action'];
  deployment_state: PublishState;
  payment_enabled: boolean;
  payment_verified: boolean;
  draft_revision: number;
  updated_at: string;
  last_published_at: string | null;
}

export interface PublishBatchItemValidation {
  business_id: string;
  business_name: string;
  intended_action: PrivateBusinessMetadata['intended_action'];
  draft_revision: number;
  valid: boolean;
  errors: string[];
  payment_verified: boolean;
  requires_reauth: boolean;
  diff_summary: string[];
}

export interface PublishRecord {
  commit_sha: string;
  idempotency_key: string;
  business_ids: string[];
  state: PublishState;
  created_at: string;
  updated_at: string;
  commit_message: string;
  deployment_id?: string | null;
  deployment_url?: string | null;
  logs_url?: string | null;
  verified_urls?: string[];
  error_message?: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    fieldErrors?: Record<string, string[]>;
  };
}

export interface ApiSuccessBody<T> {
  data: T;
}
