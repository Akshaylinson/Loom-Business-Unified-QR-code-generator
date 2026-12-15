import {
  ALLOWED_ATTRIBUTION_SOURCES,
  ANALYTICS_EVENT_TYPES,
  BUSINESS_STATUSES,
  STAGED_IMAGE_FILENAME_PATTERN,
  FONT_ALLOWLIST,
  LIMITS,
  LINK_TYPES,
  PUBLISH_STATES,
  SCHEMA_VERSION,
} from './constants';
import { z } from 'zod';
import {
  isSafeHttpsUrl,
  isValidE164Phone,
  isValidHexColor,
  isValidLocalAssetPath,
  isValidUpiVpa,
  isValidUuid,
  hasControlChars,
  meetsWcagAA,
} from './utils';

export const UuidSchema = z
  .string()
  .refine((val) => isValidUuid(val), { message: 'Must be a valid lowercase canonical UUID' });

export const SafeText = (maxLen: number, minLen = 0) =>
  z
    .string()
    .min(minLen)
    .max(maxLen)
    .refine((val) => !hasControlChars(val), { message: 'Contains invalid control characters' });

export const NullableSafeText = (maxLen: number) =>
  SafeText(maxLen, 1)
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === '' ? null : v));

export const SafeHttpsUrlSchema = z
  .string()
  .max(2048)
  .refine((val) => isSafeHttpsUrl(val), {
    message: 'URL must be a valid HTTPS URL without credentials or unsafe schemes',
  });

export const AssetOrHttpsUrlSchema = z
  .string()
  .max(2048)
  .refine((val) => isValidLocalAssetPath(val) || isSafeHttpsUrl(val), {
    message: 'Asset URL must be a verified local business asset path or safe HTTPS URL',
  });

export const E164PhoneSchema = z
  .string()
  .refine((val) => isValidE164Phone(val), {
    message: 'Phone number must be in E.164 format (e.g. +919876543210)',
  });

export const EmailSchema = z.string().email().max(254);

export const HexColorSchema = z
  .string()
  .refine((val) => isValidHexColor(val), { message: 'Color must be a 6-digit hex code (#RRGGBB)' });

export const UpiVpaSchema = z
  .string()
  .refine((val) => isValidUpiVpa(val), { message: 'Must be a valid UPI ID (e.g. merchant@bank)' });

export const ContactSchema = z.object({
  phone: E164PhoneSchema.nullable().default(null),
  email: EmailSchema.nullable().default(null),
  whatsapp: E164PhoneSchema.nullable().default(null),
  address: SafeText(300, 1).nullable().default(null),
  location_url: SafeHttpsUrlSchema.nullable().default(null),
  opening_hours: SafeText(200, 1).nullable().default(null),
});

export const ThemeSchema = z.object({
  background_color: HexColorSchema,
  font_color: HexColorSchema,
  font_family: z.enum(FONT_ALLOWLIST),
});

export const LinkItemSchema = z
  .object({
    id: UuidSchema,
    type: z.enum(LINK_TYPES),
    label: SafeText(80, 1),
    description: SafeText(120, 1).nullable().default(null),
    url: z.string().min(1).max(2048),
    order: z.number().int().min(0).max(10000),
    enabled: z.boolean().default(true),
  })
  .superRefine((item, ctx) => {
    if (hasControlChars(item.url)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'URL contains control characters' });
      return;
    }
    if (item.type === 'phone') {
      const cleaned = item.url.startsWith('tel:') ? item.url.slice(4) : item.url;
      if (!isValidE164Phone(cleaned)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'Phone link must use E.164 number' });
      }
      return;
    }
    if (item.type === 'email') {
      const cleaned = item.url.startsWith('mailto:') ? item.url.slice(7) : item.url;
      if (!EmailSchema.safeParse(cleaned).success) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'Email link must be a valid email address' });
      }
      return;
    }
    if (item.type === 'wifi') {
      // Wi-Fi password — any non-empty string up to 2048 chars, no URL validation needed
      return;
    }
    if (item.type === 'custom') {
      // Custom links accept either a valid HTTPS URL or any plain text (copied to clipboard)
      return;
    }
    if (!isSafeHttpsUrl(item.url)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'External link URL must use HTTPS' });
    }
  });

export const PaymentSchema = z.object({
  enabled: z.boolean().default(false),
  upi_id: UpiVpaSchema.nullable().default(null),
  payee_name: SafeText(100, 1).nullable().default(null),
  qr_image_url: AssetOrHttpsUrlSchema.nullable().default(null),
  payment_url: SafeHttpsUrlSchema.nullable().default(null),
});

export const IsoTimestampSchema = z.string().datetime({ offset: true });

export const BusinessProfileSchema = z
  .object({
    schema_version: z.literal(SCHEMA_VERSION),
    business_id: UuidSchema,
    status: z.enum(BUSINESS_STATUSES),
    business_name: SafeText(100, 1),
    category: SafeText(100, 1).nullable().default(null),
    tagline: SafeText(100, 1).nullable().default(null),
    description: SafeText(500, 1).nullable().default(null),
    logo_url: AssetOrHttpsUrlSchema.nullable().default(null),
    cover_url: z.string().max(128).nullish(),
    contact: ContactSchema,
    theme: ThemeSchema,
    links: z.array(LinkItemSchema).max(LIMITS.MAX_LINKS).default([]),
    payment: PaymentSchema,
    created_at: IsoTimestampSchema,
    updated_at: IsoTimestampSchema,
  })
  .superRefine((profile, ctx) => {
    if (profile.cover_url != null) {
      const prefix = `/assets/businesses/${profile.business_id}/`;
      if (!profile.cover_url.startsWith(prefix) || !STAGED_IMAGE_FILENAME_PATTERN.test(profile.cover_url.slice(prefix.length))) {
        ctx.addIssue({ code: 'custom', path: ['cover_url'], message: 'Select a cover uploaded for this business' });
      }
    }
    const seen = new Set<string>();
    for (let i = 0; i < profile.links.length; i++) {
      const link = profile.links[i]!;
      if (seen.has(link.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['links', i, 'id'],
          message: 'Link IDs must be unique within a profile',
        });
      }
      seen.add(link.id);
    }
    if (profile.status === 'active' && !meetsWcagAA(profile.theme.font_color, profile.theme.background_color)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['theme', 'font_color'],
        message: 'Hero font and background colors must meet WCAG AA 4.5:1 contrast ratio',
      });
    }
    if (profile.payment.enabled) {
      if (!profile.payment.upi_id && !profile.payment.payment_url && !profile.payment.qr_image_url) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payment', 'upi_id'],
          message: 'Enabled payment requires a valid UPI ID, merchant QR, or verified payment URL',
        });
      }
      if (!profile.payment.payee_name) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payment', 'payee_name'],
          message: 'Enabled payment requires a verified payee name',
        });
      }
    }
  });

export const TombstoneProfileSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION),
  business_id: UuidSchema,
  status: z.enum(['inactive', 'retired']),
  business_name: SafeText(100, 1).optional(),
  created_at: IsoTimestampSchema,
  updated_at: IsoTimestampSchema,
});

export const PublicJsonSchema = z.union([BusinessProfileSchema, TombstoneProfileSchema]);

export const PrivateBusinessMetadataSchema = z.object({
  business_id: UuidSchema,
  owner_name: SafeText(120, 1).nullable().default(null),
  owner_contact: SafeText(160, 1).nullable().default(null),
  onboarding_date: z.string().nullable().default(null),
  internal_notes: SafeText(2000, 0).default(''),
  qr_delivered: z.boolean().default(false),
  verification_record: SafeText(500, 0).default(''),
  approval_timestamp: z.string().nullable().default(null),
  verified_payment_fingerprint: z.string().nullable().default(null),
  qr_content_hash: z.string().nullable().default(null),
  intended_action: z.enum(['create', 'update', 'deactivate', 'restore', 'retire', 'none']).default('none'),
  has_pending_draft: z.boolean().default(false),
  draft_revision: z.number().int().min(0).default(1),
  baseline_sha: z.string().nullable().default(null),
  last_published_commit: z.string().nullable().default(null),
  last_published_at: z.string().nullable().default(null),
  deployment_state: z.enum(PUBLISH_STATES).default('draft'),
  analytics_enabled: z.boolean().default(true),
});

export const LoginRequestSchema = z.object({
  username: SafeText(80, 1),
  password: z.string().min(8).max(200),
});

export const BootstrapAdminRequestSchema = z.object({
  username: SafeText(80, 1),
  password: z.string().min(10).max(200),
});

export const ReauthRequestSchema = z.object({
  password: z.string().min(8).max(200),
  action: z.enum(['payment_approval', 'publish_destructive', 'retire_business']),
  businessId: UuidSchema.optional(),
});

export const CreateBusinessRequestSchema = z.object({
  business_name: SafeText(100, 1),
  category: SafeText(100, 1).nullable().optional().default(null),
  tagline: SafeText(100, 1).nullable().optional().default(null),
  owner_name: SafeText(120, 1).nullable().optional().default(null),
  owner_contact: SafeText(160, 1).nullable().optional().default(null),
});

export const UpdateDraftRequestSchema = z.object({
  profile: BusinessProfileSchema,
  metadata: PrivateBusinessMetadataSchema.partial().optional(),
  expected_revision: z.number().int().min(0),
});

export const PaymentApprovalRequestSchema = z.object({
  verification_record: SafeText(500, 5),
  qr_content_hash: z.string().max(128).nullable().optional().default(null),
  reauth_proof: z.string().min(10),
});

export const PublishValidateRequestSchema = z.object({
  business_ids: z.array(UuidSchema).min(1).max(200),
});

export const PublishRequestSchema = z.object({
  items: z
    .array(
      z.object({
        business_id: UuidSchema,
        expected_revision: z.number().int().min(0),
      }),
    )
    .min(1)
    .max(200),
  idempotency_key: SafeText(100, 8),
  commit_message: SafeText(200, 3).optional(),
  reauth_proof: z.string().min(10).optional(),
});

export const AnalyticsEventSchema = z.object({
  businessId: UuidSchema,
  eventType: z.enum(ANALYTICS_EVENT_TYPES),
  linkId: UuidSchema.optional(),
  linkType: z.enum(LINK_TYPES).optional(),
  source: z.enum(ALLOWED_ATTRIBUTION_SOURCES).optional(),
  tagId: z.string().max(32).optional().catch(undefined),
  eventId: UuidSchema,
});

export const AnalyticsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  businessId: UuidSchema.optional(),
  eventType: z.enum(ANALYTICS_EVENT_TYPES).optional(),
});
