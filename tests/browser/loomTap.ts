// Runs against a disposable Worker, SQLite database and static production build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import QRCode from 'qrcode';
import { chromium } from 'playwright-core';
import { LocalFilesystemStorageAdapter } from '../../server/localAdapter';
import { LocalSqliteD1 } from '../../server/localSqliteD1';
import { createLoomApp } from '../../worker/src/app';
import { DEFAULT_PUBLIC_ORIGIN } from '../../src/shared/constants';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-tap-browser-'));
const db = new LocalSqliteD1(
  path.join(dir, 'db.sqlite'),
  path.resolve('worker/migrations/0001_analytics.sql'),
);
const storage = new LocalFilesystemStorageAdapter(dir);
const created = await storage.createBusiness({ business_name: 'Tap Test Cafe' });
const id = created.business_id;
assert.ok(created.draft);
const wifiSecret = 'isolated-wifi-password';
const merchant = 'fixture@bank';
const qrAsset = '/assets/businesses/' + id + '/fixture0001.png';
fs.mkdirSync(path.join(dir, 'public/assets/businesses', id), { recursive: true });
await QRCode.toFile(path.join(dir, 'public', qrAsset), 'upi://pay?pa=fixture@bank');
const configured = await storage.saveDraft(
  id,
  {
    ...created.draft,
    links: [
      {
        id: crypto.randomUUID(),
        type: 'wifi',
        label: 'Guest Wi-Fi',
        description: null,
        url: wifiSecret,
        order: 0,
        enabled: true,
      },
    ],
    payment: {
      ...created.draft.payment,
      enabled: true,
      payee_name: 'Fixture Cafe',
      upi_id: merchant,
      qr_image_url: qrAsset,
    },
  },
  undefined,
  created.metadata.draft_revision,
);
assert.equal((await storage.validatePublish([id])).can_publish, false);
await storage.recordPaymentApproval(id, 'Approved simulated merchant in test fixture', null);
await storage.publishBatch(
  [{ business_id: id, expected_revision: configured.metadata.draft_revision }],
  'test-publish-first',
);
const app = createLoomApp(() => ({
  storage,
  analyticsDb: db,
  sessionSecret: 'isolated-browser-fixture-secret-0123456',
  adminUsername: 'admin',
  adminPasswordHash: null,
  publicOrigin: DEFAULT_PUBLIC_ORIGIN,
  productionBranch: 'main',
  draftBranch: 'draft',
  analyticsEnabled: true,
  githubConfigured: false,
  cloudflarePagesConfigured: false,
}));
const server = express();
server.use('/api/v1', express.text({ type: '*/*' }), async (req, res) => {
  const result = await app.request('http://' + req.headers.host + req.originalUrl, {
    method: req.method,
    headers: new Headers(
      Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string'),
    ),
    body: req.method === 'GET' ? undefined : req.body,
  });
  result.headers.forEach((v, k) => res.setHeader(k, v));
  res.status(result.status).send(Buffer.from(await result.arrayBuffer()));
});
server.use(express.static(path.join(dir, 'public')), express.static(path.resolve('dist')));
server.get('*', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
const http = server.listen(0, '127.0.0.1');
await new Promise((resolve) => http.once('listening', resolve));
const address = http.address();
assert.ok(address && typeof address === 'object');
const base = 'http://127.0.0.1:' + address.port;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox'],
});
try {
  const ctx = await browser.newContext();
  await ctx.route(DEFAULT_PUBLIC_ORIGIN + '/**', async (route) => {
    const response = await ctx.request.get(base + new URL(route.request().url()).pathname);
    await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  await ctx.request.post(base + '/api/v1/auth/bootstrap', {
    data: { username: 'admin', password: 'BrowserFixtureOnly123' },
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('dialog', (dialog) => void dialog.accept());
  page.on('pageerror', (err) => console.error(err.message));
  await page.goto(base + '/admin/nfc');
  await page.getByText('Published profile verified on the public site').waitFor();
  await page.getByLabel('Label', { exact: true }).fill('Reception');
  await page.getByRole('button', { name: 'Register tag', exact: true }).click();
  await page.getByText('Browser writing unavailable.', { exact: false }).waitFor();
  const destination = await page.locator('code').filter({ hasText: '&tag=' }).innerText();
  await page.getByText('Manual programming with NFC Tools', { exact: true }).click();
  await page.getByLabel('Read-back URI', { exact: true }).fill(destination);
  await page.getByRole('button', { name: 'Record manual verification' }).click();
  await page.getByRole('status').filter({ hasText: 'verification manual' }).waitFor();

  type MockDevice = { uri: string; fail: boolean; locked: boolean; hold: boolean };
  await page.addInitScript({ path: path.resolve('tests/browser/mock-reader.js') });
  await page.reload();
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  await btn('Write blank NFC tag').click();
  await page.getByRole('status').filter({ hasText: 'already contains data' }).waitFor();
  await btn('Inspect tag').click();
  await page.getByRole('status').filter({ hasText: 'Existing URI' }).waitFor();
  await btn('Overwrite inspected tag').click();
  await page.getByRole('status').filter({ hasText: 'Inventory saved · written' }).waitFor();
  async function mock(values: Partial<MockDevice>) {
    await page.evaluate(
      (v) => Object.assign((window as unknown as { mockNfc: MockDevice }).mockNfc, v),
      values,
    );
  }
  await mock({ uri: 'incorrect' });
  await btn('Verify by read-back').click();
  await page.getByRole('status').filter({ hasText: 'mismatch' }).waitFor();
  assert.ok(await btn('Permanently lock tag').isDisabled());
  await mock({ hold: true });
  await btn('Verify by read-back').click();
  await btn('Cancel NFC operation').click();
  await page.getByRole('status').filter({ hasText: 'cancelled' }).waitFor();
  await mock({ hold: false, uri: destination });
  await btn('Verify by read-back').click();
  await page.getByRole('status').filter({ hasText: 'verification readback' }).waitFor();
  await btn('Permanently lock tag').click();
  await page.getByRole('status').filter({ hasText: 'Locked tag URI read back' }).waitFor();
  await btn('Mark distributed').click();
  await page.getByRole('status').filter({ hasText: 'Inventory saved · distributed' }).waitFor();
  const target = new URL(destination);
  const qr = DEFAULT_PUBLIC_ORIGIN + target.pathname + '?src=qr';
  await page.goto(base + '/admin/qr/' + id);
  await page.getByLabel('Installed tag').selectOption(target.searchParams.get('tag')!);
  await page.getByLabel('URL read from the scanned QR proof').fill(qr);
  await page.getByLabel('URL read from the installed NFC tag').fill(destination);
  await page.getByLabel('I tested both').check();
  await page.getByText('Pair verified.', { exact: false }).waitFor();
  await btn('Print-ready layout').click();
  await page.getByText('TAP OR SCAN', { exact: true }).waitFor();
  assert.equal(await page.getByAltText('Printable QR code').count(), 1);
  for (const query of [target.search, '?src=qr', '?src=nfc&tag=malformed', '?src=bad']) {
    const receipt = page.waitForResponse(
      (res) => res.url() === base + '/api/v1/events' && res.status() === 204,
    );
    await page.goto(base + target.pathname + query);
    await page.getByRole('heading', { name: 'Tap Test Cafe' }).waitFor();
    await receipt;
    if (query === target.search) {
      for (const [control, expectedEvent] of [
        ['Guest Wi-Fi', 'wifi_copy'],
        ['Pay with UPI', 'upi_intent'],
        ['Merchant QR', 'merchant_qr_reveal'],
      ] as const) {
        const delivered = page.waitForResponse((res) => res.url() === base + '/api/v1/events');
        await btn(control).click();
        const response = await delivered;
        const data = response.request().postDataJSON();
        assert.equal(data.source, 'nfc');
        assert.equal(data.eventType, expectedEvent);
        assert.ok(!JSON.stringify(data).includes(wifiSecret) && !JSON.stringify(data).includes(merchant));
      }
    }
  }
  await page.goto(base + '/admin/analytics');
  await btn('Drilldown').click();
  const report = page.locator('#loom-insights');
  await report.getByText('Reception', { exact: true }).waitFor();
  await page.getByLabel('Access source').selectOption('nfc');
  await report.getByText(/Loom Monthly Insights/).waitFor();
  await report.getByText(/· nfc/).waitFor();
  await report.getByText('Guest Wi-Fi password copies · 1').waitFor();
  await report.getByText('Merchant QR opened').waitFor();
  await report.getByText('Pay with UPI tapped').waitFor();
  const csv = await ctx.request.get(base + '/api/v1/admin/analytics/export?source=nfc');
  assert.match(await csv.text(), /profile_visit,nfc,2,nfc/);
  // The same stored URI and printed QR must still resolve after a new publication.
  const liveRecord = await storage.getBusiness(id);
  assert.ok(liveRecord?.published && 'theme' in liveRecord.published);
  const revision = await storage.saveDraft(
    id,
    { ...liveRecord.published, business_name: 'Updated Cafe' },
    undefined,
    liveRecord.metadata.draft_revision,
  );
  await storage.publishBatch(
    [{ business_id: id, expected_revision: revision.metadata.draft_revision }],
    'publish-update',
  );
  await page.route('**/api/v1/events', (route) => route.abort());
  for (const uri of [destination, qr]) {
    const url = new URL(uri);
    await page.goto(base + url.pathname + url.search);
    await page.getByRole('heading', { name: 'Updated Cafe' }).waitFor();
  }
  console.log(
    'Passed browser NFC failure, cancel, overwrite, manual and physical-readback mocks, lock, distribution, QR pairing, four public visits and filtered report.',
  );
} finally {
  await browser.close();
  await new Promise<void>((resolve) => http.close(() => resolve()));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
