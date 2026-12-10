import { ANALYTICS_TIMEZONE, DEFAULT_PUBLIC_ORIGIN, LIMITS, SCHEMA_VERSION } from './constants';
import type { BusinessProfile, LinkItem, PaymentConfig, PublicBusinessJson } from './types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const E164_REGEX = /^\+[1-9]\d{6,14}$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
const LOCAL_ASSET_REGEX = /^\/assets\/businesses\/[0-9a-f-]{36}\/[a-zA-Z0-9_-]{8,64}\.(webp|png)$/;

export function hasControlChars(value: string): boolean {
  return CONTROL_CHAR_REGEX.test(value);
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isValidE164Phone(value: string): boolean {
  return E164_REGEX.test(value.trim());
}

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_REGEX.test(value);
}

export function isValidUpiVpa(value: string): boolean {
  return UPI_VPA_REGEX.test(value.trim());
}

export function isValidLocalAssetPath(value: string): boolean {
  if (value.includes('..') || value.includes('\\') || hasControlChars(value)) {
    return false;
  }
  return LOCAL_ASSET_REGEX.test(value);
}

export function isSafeHttpsUrl(raw: string): boolean {
  if (!raw || raw.length > 2048 || /[\x00-\x1F\x7F]/.test(raw)) {
    return false;
  }
  const trimmed = raw.trim();
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.includes('..')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function getContrastRatio(foregroundHex: string, backgroundHex: string): number {
  if (!isValidHexColor(foregroundHex) || !isValidHexColor(backgroundHex)) {
    return 1;
  }
  const l1 = getRelativeLuminance(foregroundHex);
  const l2 = getRelativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function meetsWcagAA(foregroundHex: string, backgroundHex: string): boolean {
  return getContrastRatio(foregroundHex, backgroundHex) >= LIMITS.MIN_CONTRAST_RATIO;
}

export function buildTelUri(phone: string): string | null {
  const clean = phone.trim();
  if (!isValidE164Phone(clean)) return null;
  return `tel:${clean}`;
}

export function buildMailtoUri(email: string): string | null {
  const clean = email.trim();
  if (!clean || hasControlChars(clean) || !clean.includes('@')) return null;
  return `mailto:${encodeURIComponent(clean).replace(/%40/g, '@')}`;
}

export function buildWhatsAppUrl(phone: string, prefillText?: string): string | null {
  const clean = phone.trim();
  if (!isValidE164Phone(clean)) return null;
  const digits = clean.replace(/^\+/, '');
  const base = `https://wa.me/${digits}`;
  if (prefillText && !hasControlChars(prefillText)) {
    return `${base}?text=${encodeURIComponent(prefillText.slice(0, 200))}`;
  }
  return base;
}

export interface UpiIntentParams {
  upiId: string;
  payeeName: string;
  amount?: string | number | null;
  note?: string;
}

export function validateUpiAmount(rawAmount: string | number | null | undefined): {
  valid: boolean;
  formatted: string | null;
  error?: string;
} {
  if (rawAmount === null || rawAmount === undefined || String(rawAmount).trim() === '') {
    return { valid: true, formatted: null };
  }
  const str = String(rawAmount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    return { valid: false, formatted: null, error: 'Enter a valid INR amount with up to 2 decimal places' };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, formatted: null, error: 'Amount must be greater than zero' };
  }
  if (num > LIMITS.MAX_UPI_AMOUNT_INR) {
    return {
      valid: false,
      formatted: null,
      error: `Amount cannot exceed INR ${LIMITS.MAX_UPI_AMOUNT_INR.toLocaleString('en-IN')}`,
    };
  }
  return { valid: true, formatted: num.toFixed(2) };
}

export function buildUpiIntentUri(params: UpiIntentParams): string | null {
  const vpa = params.upiId.trim();
  const payee = params.payeeName.trim();
  if (!isValidUpiVpa(vpa) || !payee || hasControlChars(payee)) {
    return null;
  }
  const amountCheck = validateUpiAmount(params.amount);
  if (!amountCheck.valid) {
    return null;
  }

  const query = new URLSearchParams();
  query.set('pa', vpa);
  query.set('pn', payee);
  query.set('cu', 'INR');
  if (amountCheck.formatted) {
    query.set('am', amountCheck.formatted);
  }
  if (params.note && !hasControlChars(params.note)) {
    query.set('tn', params.note.trim().slice(0, 50));
  }
  return `upi://pay?${query.toString().replace(/\+/g, '%20')}`;
}

export function parseUpiUri(uri: string): { upiId: string | null; payeeName: string | null } | null {
  if (!uri || !uri.toLowerCase().startsWith('upi://pay')) {
    return null;
  }
  try {
    const parsed = new URL(uri);
    const pa = parsed.searchParams.get('pa');
    const pn = parsed.searchParams.get('pn');
    return {
      upiId: pa && isValidUpiVpa(pa) ? pa.trim() : null,
      payeeName: pn ? pn.trim() : null,
    };
  } catch {
    return null;
  }
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computePaymentFingerprint(
  payment: Pick<PaymentConfig, 'upi_id' | 'payee_name' | 'qr_image_url' | 'payment_url'>,
  qrContentHash?: string | null,
): Promise<string> {
  const canonical = JSON.stringify({
    upi_id: payment.upi_id ? payment.upi_id.trim().toLowerCase() : null,
    payee_name: payment.payee_name ? payment.payee_name.trim() : null,
    qr_image_url: payment.qr_image_url ? payment.qr_image_url.trim() : null,
    payment_url: payment.payment_url ? payment.payment_url.trim() : null,
    qr_content_hash: qrContentHash ? qrContentHash.trim().toLowerCase() : null,
  });
  return sha256Hex(canonical);
}

function escapeVCardValue(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function generateVCard(profile: BusinessProfile, canonicalUrl?: string): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`FN:${escapeVCardValue(profile.business_name)}`);
  lines.push(`ORG:${escapeVCardValue(profile.business_name)}`);
  if (profile.category) {
    lines.push(`TITLE:${escapeVCardValue(profile.category)}`);
  }
  if (profile.contact.phone) {
    lines.push(`TEL;TYPE=WORK,VOICE:${profile.contact.phone}`);
  }
  if (profile.contact.whatsapp && profile.contact.whatsapp !== profile.contact.phone) {
    lines.push(`TEL;TYPE=CELL:${profile.contact.whatsapp}`);
  }
  if (profile.contact.email) {
    lines.push(`EMAIL;TYPE=WORK:${escapeVCardValue(profile.contact.email)}`);
  }
  if (profile.contact.address) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(profile.contact.address)};;;;`);
  }
  const websiteLink = profile.links.find((l) => l.enabled && l.type === 'website');
  if (websiteLink && isSafeHttpsUrl(websiteLink.url)) {
    lines.push(`URL:${websiteLink.url}`);
  } else if (canonicalUrl && isSafeHttpsUrl(canonicalUrl)) {
    lines.push(`URL:${canonicalUrl}`);
  }
  if (profile.tagline) {
    lines.push(`NOTE:${escapeVCardValue(profile.tagline)}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function toKolkataDay(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: ANALYTICS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function shiftKolkataDay(dayStr: string, deltaDays: number): string {
  const [y, m, d] = dayStr.split('-').map(Number);
  const utcMs = Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1) + deltaDays * 86400 * 1000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function daysBetweenIsoDates(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return -1;
  return Math.round((end - start) / 86400000);
}

export function sortLinksStable(links: LinkItem[]): LinkItem[] {
  return [...links].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.id.localeCompare(b.id);
  });
}

export function buildPublicBusinessOutput(profile: BusinessProfile): PublicBusinessJson {
  if (profile.status === 'inactive' || profile.status === 'retired') {
    return {
      schema_version: SCHEMA_VERSION,
      business_id: profile.business_id,
      status: profile.status,
      ...(profile.status === 'inactive' ? { business_name: profile.business_name } : {}),
      created_at: profile.created_at,
      updated_at: profile.updated_at,
    };
  }
  return {
    ...profile,
    links: sortLinksStable(profile.links).map((link, idx) => ({ ...link, order: idx })),
  };
}

export function buildCanonicalProfileUrl(origin: string, businessId: string, source?: 'qr'): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const base = `${cleanOrigin}/b/${businessId}`;
  return source === 'qr' ? `${base}?src=qr` : base;
}

export function isProductionOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.origin === DEFAULT_PUBLIC_ORIGIN) return true;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local') || host.endsWith('.pages.dev')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeWifiEscape(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

export function buildWifiQrPayload(opts: {
  ssid: string;
  password?: string;
  encryption: 'WPA' | 'WEP' | 'nopass';
  hidden?: boolean;
}): string {
  const s = normalizeWifiEscape(opts.ssid);
  const p = opts.encryption === 'nopass' ? '' : normalizeWifiEscape(opts.password ?? '');
  const h = opts.hidden ? 'H:true;' : '';
  return `WIFI:T:${opts.encryption};S:${s};P:${p};${h};`;
}
