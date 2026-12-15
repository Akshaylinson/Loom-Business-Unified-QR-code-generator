export const SCHEMA_VERSION = 1 as const;

export const DEFAULT_PUBLIC_ORIGIN = 'https://loom-business-unified-qr-code-generator.pages.dev';

export const PRODUCT_NAME = 'Loom';
export const PRODUCT_TAGLINE = 'One QR. Every connection.';
export const DEVELOPER_CREDIT = 'Loom — Developed by Codeless Technologies';
export const PAYMENT_DISCLAIMER = 'Complete payment in your UPI app. Confirm receipt with the business.';
export const ANALYTICS_TIMEZONE = 'Asia/Kolkata';

export const FONT_ALLOWLIST = [
  'Plus Jakarta Sans',
  'Poppins',
  'Montserrat',
  'Playfair Display',
  'Roboto',
  'Inter',
  'Noto Sans Malayalam',
] as const;

export type AllowedFont = (typeof FONT_ALLOWLIST)[number];

export const LINK_TYPES = [
  'instagram',
  'facebook',
  'whatsapp',
  'google_reviews',
  'google_maps',
  'website',
  'youtube',
  'linkedin',
  'x',
  'telegram',
  'phone',
  'email',
  'wifi',
  'digital_menu',
  'catalogue',
  'booking',
  'custom',
] as const;

export type LinkType = (typeof LINK_TYPES)[number];

export const LINK_TYPE_META: Record<LinkType, { label: string; section: 'social' | 'explore' | 'reviews' | 'direct' }> = {
  instagram: { label: 'Instagram', section: 'social' },
  facebook: { label: 'Facebook', section: 'social' },
  whatsapp: { label: 'WhatsApp', section: 'direct' },
  google_reviews: { label: 'Google Reviews', section: 'reviews' },
  google_maps: { label: 'Google Maps', section: 'direct' },
  website: { label: 'Website', section: 'explore' },
  youtube: { label: 'YouTube', section: 'social' },
  linkedin: { label: 'LinkedIn', section: 'social' },
  x: { label: 'X (Twitter)', section: 'social' },
  telegram: { label: 'Telegram', section: 'social' },
  phone: { label: 'Phone', section: 'direct' },
  email: { label: 'Email', section: 'direct' },
  wifi: { label: 'Wi-Fi Password', section: 'direct' },
  digital_menu: { label: 'Digital Menu', section: 'explore' },
  catalogue: { label: 'Catalogue', section: 'explore' },
  booking: { label: 'Booking', section: 'explore' },
  custom: { label: 'Link', section: 'social' },
};

export const BUSINESS_STATUSES = ['active', 'inactive', 'retired'] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

export const PUBLISH_STATES = [
  'draft',
  'validating',
  'committed',
  'deploying',
  'live',
  'validation_failed',
  'commit_failed',
  'deployment_failed',
  'verification_failed',
] as const;
export type PublishState = (typeof PUBLISH_STATES)[number];

export const ANALYTICS_EVENT_TYPES = [
  'profile_visit',
  'link_click',
  'call_click',
  'whatsapp_click',
  'email_click',
  'directions_click',
  'review_click',
  'share_click',
  'save_contact',
  'upi_intent',
  'merchant_qr_reveal',
  'upi_copy',
  'payment_link_click',
  'wifi_copy',
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const ALLOWED_ATTRIBUTION_SOURCES = ['qr', 'direct', 'share', 'nfc'] as const;
export type AttributionSource = (typeof ALLOWED_ATTRIBUTION_SOURCES)[number];

export const STAGED_IMAGE_FILENAME_PATTERN = /^[0-9a-f]{24}\.(?:webp|png)$/;

export const LIMITS = {
  MAX_LINKS: 50,
  MAX_JSON_BYTES: 65536, // 64 KiB
  MAX_LOGO_INPUT_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_LOGO_OUTPUT_BYTES: 200 * 1024, // 200 KB
  MAX_LOGO_DIMENSION: 512,
  MAX_COVER_INPUT_BYTES: 5 * 1024 * 1024,
  MAX_COVER_OUTPUT_BYTES: 400 * 1024,
  COVER_WIDTH: 1200,
  COVER_HEIGHT: 400,
  MAX_QR_ASSET_BYTES: 500 * 1024, // 500 KB
  MAX_UPI_AMOUNT_INR: 100000,
  MIN_CONTRAST_RATIO: 4.5,
  ANALYTICS_MAX_DAYS: 90,
  SESSION_TTL_SECONDS: 8 * 60 * 60, // 8 hours
  REAUTH_TTL_SECONDS: 5 * 60, // 5 minutes
  PAGES_MONTHLY_BUILD_LIMIT: 500,
  D1_DAILY_WRITE_LIMIT: 100000,
  WORKER_DAILY_REQ_LIMIT: 100000,
} as const;

export interface ThemePreset {
  id: string;
  name: string;
  background_color: string;
  font_color: string;
  font_family: AllowedFont;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'pure-white',
    name: 'Pure White',
    background_color: '#FFFFFF',
    font_color: '#0F172A',
    font_family: 'Plus Jakarta Sans',
  },
  {
    id: 'obsidian-ink',
    name: 'Obsidian Ink',
    background_color: '#0F172A',
    font_color: '#FFFFFF',
    font_family: 'Plus Jakarta Sans',
  },
  {
    id: 'kerala-forest',
    name: 'Forest Green',
    background_color: '#174936',
    font_color: '#FFFFFF',
    font_family: 'Poppins',
  },
  {
    id: 'cobalt-studio',
    name: 'Cobalt Studio',
    background_color: '#1E3A8A',
    font_color: '#FFFFFF',
    font_family: 'Montserrat',
  },
  {
    id: 'editorial-espresso',
    name: 'Warm Espresso',
    background_color: '#29201B',
    font_color: '#FAF7F5',
    font_family: 'Playfair Display',
  },
  {
    id: 'slate-mist',
    name: 'Soft Slate',
    background_color: '#F1F5F9',
    font_color: '#0F172A',
    font_family: 'Inter',
  },
];
