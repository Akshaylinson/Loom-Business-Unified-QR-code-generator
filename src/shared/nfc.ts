import { buildCanonicalProfileUrl, isProductionOrigin, isValidUuid } from './utils';

export const PRODUCTS = [
  'NFC sticker',
  'NFC + QR counter stand',
  'Acrylic NFC stand',
  'NFC business card',
  'Restaurant table sticker',
  'Entrance sticker',
  'Custom accessory',
] as const;
export const CHIPS = ['NTAG213', 'NTAG215', 'NTAG216', 'Other NDEF'] as const;
export const CHIP_BYTES = { NTAG213: 144, NTAG215: 504, NTAG216: 888 } as const;
export const TAG_ID = /^NFC-[A-F0-9]{12}$/;
export type AccessSource = 'qr' | 'nfc' | 'other';
export type TagStatus =
  'created' | 'written' | 'verified' | 'locked' | 'distributed' | 'inactive' | 'replaced';
export type TagAction = 'write' | 'verify' | 'manual' | 'lock' | 'distribute' | 'deactivate' | 'replace';
export interface TapTag {
  id: string;
  business_id: string;
  label: string;
  product: (typeof PRODUCTS)[number];
  chip: (typeof CHIPS)[number];
  capacity: number;
  placement: string;
  notes: string;
  unit_cost_inr: number | null;
  destination: string;
  created_at: string;
  programmed_at: string | null;
  verification: 'none' | 'manual' | 'readback';
  locked: number;
  status: TagStatus;
  revision: number;
}
export function nfcDestination(origin: string, businessId: string, tag?: string): string {
  if (
    !isProductionOrigin(origin) ||
    new URL(origin).origin !== origin.replace(/\/$/, '') ||
    !isValidUuid(businessId) ||
    (tag !== undefined && !TAG_ID.test(tag))
  ) {
    throw new Error('Invalid production origin, business UUID, or NFC tag ID.');
  }
  return buildCanonicalProfileUrl(origin, businessId) + '?src=nfc' + (tag ? '&tag=' + tag : '');
}

// Conservative Type 2 estimate: allow the writer to omit URI prefix compression.
// URI identifier byte, record header/type/length, NDEF TLV, terminator and 8 spare bytes.
export function ndefBytes(url: string): number {
  const payload = new TextEncoder().encode(url).length + 1;
  const record = payload + (payload <= 255 ? 4 : 7);
  return record + (record < 255 ? 2 : 4) + 1 + 8;
}
export function canApply(tag: TapTag, action: TagAction): boolean {
  if (tag.status === 'replaced') return false;
  if (action === 'replace') return true;
  if (tag.status === 'inactive') return false;
  switch (action) {
    case 'deactivate':
      return true;
    case 'write':
      return !tag.locked && tag.status !== 'distributed';
    case 'verify':
      return ['written', 'verified'].includes(tag.status);
    case 'manual':
      return !tag.locked && ['created', 'written', 'verified'].includes(tag.status);
    case 'lock':
      return !tag.locked && tag.verification === 'readback' && tag.status === 'verified';
    case 'distribute':
      return ['verified', 'locked'].includes(tag.status);
  }
}
