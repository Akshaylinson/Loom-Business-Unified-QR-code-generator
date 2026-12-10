import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  buildCanonicalProfileUrl,
  buildPublicBusinessOutput,
  buildTelUri,
  buildUpiIntentUri,
  buildWhatsAppUrl,
  buildWifiQrPayload,
  computePaymentFingerprint,
  escapeCsvCell,
  generateVCard,
  getContrastRatio,
  isSafeHttpsUrl,
  isValidE164Phone,
  isValidUpiVpa,
  isValidUuid,
  meetsWcagAA,
  sortLinksStable,
  toKolkataDay,
  validateUpiAmount,
} from '../../src/shared/utils';
import { BusinessProfileSchema } from '../../src/shared/schemas';

test('UUID validation enforces lowercase canonical UUIDs', () => {
  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('550E8400-E29B-41D4-A716-446655440000'), false);
  assert.equal(isValidUuid('../etc/passwd'), false);
  assert.equal(isValidUuid('not-a-uuid'), false);
});

test('URL safety rejects javascript:, data:, credentials, http, and control chars', () => {
  assert.equal(isSafeHttpsUrl('https://loom.codelessai.in/b/test'), true);
  assert.equal(isSafeHttpsUrl('http://example.com'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpsUrl('https://user:pass@example.com'), false);
  assert.equal(isSafeHttpsUrl('https://example.com/\nbad'), false);
});

test('WCAG AA contrast ratio validates white/dark/brand combinations', () => {
  assert.equal(getContrastRatio('#0F172A', '#FFFFFF') >= 15, true);
  assert.equal(meetsWcagAA('#FFFFFF', '#174936'), true);
  assert.equal(meetsWcagAA('#94A3B8', '#FFFFFF'), false);
});

test('UPI intent builder encodes payee, VPA, and validated INR amounts', () => {
  const validAmt = validateUpiAmount('249.5');
  assert.equal(validAmt.valid, true);
  assert.equal(validAmt.formatted, '249.50');

  assert.equal(validateUpiAmount('-10').valid, false);
  assert.equal(validateUpiAmount('10.123').valid, false);
  assert.equal(validateUpiAmount('9999999').valid, false);

  const uri = buildUpiIntentUri({
    upiId: 'merchant@bank',
    payeeName: 'Example Store',
    amount: '100',
  });
  assert.equal(uri, 'upi://pay?pa=merchant%40bank&pn=Example%20Store&cu=INR&am=100.00');
  assert.equal(isValidUpiVpa('merchant@bank'), true);
  assert.equal(isValidUpiVpa('invalid-vpa'), false);
});

test('Phone, WhatsApp, and vCard escaping handle Malayalam Unicode safely', () => {
  assert.equal(isValidE164Phone('+919847012345'), true);
  assert.equal(isValidE164Phone('9847012345'), false);
  assert.equal(buildTelUri('+919847012345'), 'tel:+919847012345');
  assert.equal(buildWhatsAppUrl('+919847012345'), 'https://wa.me/919847012345');

  const vcf = generateVCard({
    schema_version: 1,
    business_id: '550e8400-e29b-41d4-a716-446655440000',
    status: 'active',
    business_name: 'Kochi Roasters, Fort; കൊച്ചി',
    category: 'Cafe',
    tagline: 'Fresh coffee',
    description: null,
    logo_url: null,
    contact: {
      phone: '+919847012345',
      email: null,
      whatsapp: null,
      address: 'Fort Kochi, Kerala',
      location_url: null,
      opening_hours: null,
    },
    theme: { background_color: '#FFFFFF', font_color: '#0F172A', font_family: 'Noto Sans Malayalam' },
    links: [],
    payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  });
  assert.equal(vcf.includes('FN:Kochi Roasters\\, Fort\\; കൊച്ചി'), true);
  assert.equal(vcf.includes('EMAIL'), false);
});

test('Payment fingerprint changes whenever payee, UPI ID, or QR changes', async () => {
  const fp1 = await computePaymentFingerprint({
    upi_id: 'shop@bank',
    payee_name: 'Shop One',
    qr_image_url: null,
    payment_url: null,
  });
  const fp2 = await computePaymentFingerprint({
    upi_id: 'attacker@bank',
    payee_name: 'Shop One',
    qr_image_url: null,
    payment_url: null,
  });
  assert.notEqual(fp1, fp2);
});

test('Tombstone output strips contact, links, and payment for inactive/retired profiles', () => {
  const pub = buildPublicBusinessOutput({
    schema_version: 1,
    business_id: '550e8400-e29b-41d4-a716-446655440000',
    status: 'retired',
    business_name: 'Old Store',
    category: 'Retail',
    tagline: 'Tag',
    description: 'Desc',
    logo_url: null,
    contact: {
      phone: '+919847012345',
      email: 'a@b.com',
      whatsapp: null,
      address: 'Addr',
      location_url: null,
      opening_hours: null,
    },
    theme: { background_color: '#FFFFFF', font_color: '#0F172A', font_family: 'Inter' },
    links: [
      {
        id: '12f4f8dd-2b8d-4dac-a9cc-9b9e1a1b6f01',
        type: 'website',
        label: 'Site',
        description: null,
        url: 'https://example.com',
        order: 0,
        enabled: true,
      },
    ],
    payment: { enabled: true, upi_id: 'a@bank', payee_name: 'Owner', qr_image_url: null, payment_url: null },
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  });
  assert.equal('links' in pub, false);
  assert.equal('payment' in pub, false);
  assert.equal('contact' in pub, false);
});

test('CSV escaping prevents spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(escapeCsvCell('Normal Name, Inc.'), '"Normal Name, Inc."');
});

test('Asia/Kolkata day bucketing & Wi-Fi QR escaping & QR matrix roundtrip', () => {
  // 2026-12-10T20:00:00Z is 2026-12-11T01:30:00+05:30 in Asia/Kolkata
  assert.equal(toKolkataDay(new Date('2026-12-10T20:00:00Z')), '2026-12-11');
  assert.equal(buildWifiQrPayload({ ssid: 'Cafe;Guest', password: 'p:w\\d', encryption: 'WPA' }), 'WIFI:T:WPA;S:Cafe\\;Guest;P:p\\:w\\\\d;;');

  const url = buildCanonicalProfileUrl('https://loom.codelessai.in', '550e8400-e29b-41d4-a716-446655440000', 'qr');
  assert.equal(url, 'https://loom.codelessai.in/b/550e8400-e29b-41d4-a716-446655440000?src=qr');

  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const scale = 4;
  const margin = 4;
  const dim = (modules.size + margin * 2) * scale;
  const rgba = new Uint8ClampedArray(dim * dim * 4);
  for (let y = 0; y < dim; y++) {
    for (let x = 0; x < dim; x++) {
      const mx = Math.floor(x / scale) - margin;
      const my = Math.floor(y / scale) - margin;
      const isDark = mx >= 0 && my >= 0 && mx < modules.size && my < modules.size && modules.get(mx, my) === 1;
      const val = isDark ? 0 : 255;
      const idx = (y * dim + x) * 4;
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }
  const decoded = jsQR(rgba, dim, dim);
  assert.equal(decoded?.data, url);
});

test('Schema rejects low contrast active profile and invalid link order sorting', () => {
  const sorted = sortLinksStable([
    { id: '12f4f8dd-2b8d-4dac-a9cc-9b9e1a1b6f02', type: 'website', label: 'B', description: null, url: 'https://b.com', order: 2, enabled: true },
    { id: '12f4f8dd-2b8d-4dac-a9cc-9b9e1a1b6f01', type: 'website', label: 'A', description: null, url: 'https://a.com', order: 0, enabled: true },
  ]);
  assert.equal(sorted[0]?.label, 'A');

  const badContrast = BusinessProfileSchema.safeParse({
    schema_version: 1,
    business_id: '550e8400-e29b-41d4-a716-446655440000',
    status: 'active',
    business_name: 'Low Contrast',
    category: null,
    tagline: null,
    description: null,
    logo_url: null,
    contact: { phone: null, email: null, whatsapp: null, address: null, location_url: null, opening_hours: null },
    theme: { background_color: '#FFFFFF', font_color: '#E2E8F0', font_family: 'Inter' },
    links: [],
    payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  });
  assert.equal(badContrast.success, false);
});
