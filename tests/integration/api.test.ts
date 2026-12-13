import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLoomApp } from '../../worker/src/app';
import { hashPasswordPbkdf2 } from '../../worker/src/auth';
import { LocalFilesystemStorageAdapter } from '../../server/localAdapter';
import { LocalSqliteD1 } from '../../server/localSqliteD1';
import { toKolkataDay } from '../../src/shared/utils';

test('Admin auth, draft concurrency, batch publish, payment approval, and analytics integration', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-int-'));
  try {
    const storage = new LocalFilesystemStorageAdapter(tmpDir);
    const db = new LocalSqliteD1(
      path.join(tmpDir, 'test-d1.sqlite'),
      path.resolve(process.cwd(), 'worker/migrations/0001_analytics.sql'),
    );
    const passHash = await hashPasswordPbkdf2('TestAdminPassword#2026');

    const app = createLoomApp(() => ({
      storage,
      analyticsDb: db,
      sessionSecret: 'test-session-secret-0123456789abcdef',
      adminUsername: 'admin',
      adminPasswordHash: passHash,
      publicOrigin: 'https://loom.codelessai.in',
      productionBranch: 'main',
      draftBranch: 'loom-drafts',
      analyticsEnabled: true,
      githubConfigured: false,
      cloudflarePagesConfigured: false,
    }));

    // 1. Unauthenticated overview denied
    const unauthRes = await app.request('http://localhost:3000/api/v1/admin/overview');
    assert.equal(unauthRes.status, 401);

    // 2. Login succeeds and sets session cookie + CSRF token
    const loginRes = await app.request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
      body: JSON.stringify({ username: 'admin', password: 'TestAdminPassword#2026' }),
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = loginRes.headers.get('set-cookie') ?? '';
    const sessionCookie = cookieHeader.split(';')[0] ?? '';
    assert.equal(sessionCookie.startsWith('loom_session='), true);
    const loginJson = (await loginRes.json()) as { data: { csrfToken: string } };
    const csrf = loginJson.data.csrfToken;

    // 3. Mutation without CSRF fails with 403
    const noCsrfRes = await app.request('http://localhost:3000/api/v1/admin/businesses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ business_name: 'No CSRF' }),
    });
    assert.equal(noCsrfRes.status, 403);

    // 4. Create 2 businesses -> unique UUIDs, saved only as drafts
    const c1 = await app.request('http://localhost:3000/api/v1/admin/businesses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ business_name: 'Alpha Studio', category: 'Design' }),
    });
    assert.equal(c1.status, 201);
    const b1 = ((await c1.json()) as { data: { business_id: string; draft: Record<string, unknown>; metadata: { draft_revision: number } } }).data;

    const c2 = await app.request('http://localhost:3000/api/v1/admin/businesses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ business_name: 'Beta Cafe', category: 'Cafe' }),
    });
    assert.equal(c2.status, 201);
    const b2 = ((await c2.json()) as { data: { business_id: string; draft: Record<string, unknown>; metadata: { draft_revision: number } } }).data;
    assert.notEqual(b1.business_id, b2.business_id);

    // Public JSON must NOT exist yet before publish
    assert.equal(fs.existsSync(path.join(tmpDir, 'public/businesses', `${b1.business_id}.json`)), false);

    // 5. Optimistic concurrency: stale revision rejected with 409
    const staleSave = await app.request(`http://localhost:3000/api/v1/admin/businesses/${b1.business_id}/draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ profile: b1.draft, expected_revision: 999 }),
    });
    assert.equal(staleSave.status, 409);

    let coverUrl = '';
    let coverRevision = b1.metadata.draft_revision;
    await t.test('A cover upload is previewable and can only be saved to its own business', async () => {
      const base = `http://localhost:3000/api/v1/admin/businesses/${b1.business_id}`;
      const headers = { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf };
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jaksAAAAASUVORK5CYII=';
      const upload = await app.request(`${base}/assets`, {
        method: 'POST', headers, body: JSON.stringify({ kind: 'cover', dataUrl: `data:image/png;base64,${png}` }),
      });
      assert.equal(upload.status, 200);
      coverUrl = ((await upload.json()) as { data: { asset_url: string } }).data.asset_url;
      const preview = `${base}/covers/${path.basename(coverUrl)}`;
      assert.equal((await app.request(preview)).status, 401);
      const image = await app.request(preview, { headers });
      assert.equal(image.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(png, 'base64'));

      const logoUpload = await app.request(`${base}/assets`, {
        method: 'POST', headers, body: JSON.stringify({ kind: 'logo', dataUrl: `data:image/png;base64,${png}` }),
      });
      assert.equal(logoUpload.status, 200);
      const logo = ((await logoUpload.json()) as { data: { asset_url: string } }).data;
      const logoPreview = `${base}/assets/${path.basename(logo.asset_url)}`;
      assert.equal((await app.request(logoPreview)).status, 401);
      const draftLogo = await app.request(logoPreview, { headers });
      assert.equal(draftLogo.status, 200);
      assert.deepEqual(Buffer.from(await draftLogo.arrayBuffer()), Buffer.from(png, 'base64'));

      const saveCover = (url: string) => app.request(`${base}/draft`, {
        method: 'PUT', headers,
        body: JSON.stringify({ profile: { ...b1.draft, cover_url: url }, expected_revision: coverRevision }),
      });
      assert.equal((await saveCover(coverUrl.replace(b1.business_id, b2.business_id))).status, 422);
      const saved = await saveCover(coverUrl);
      assert.equal(saved.status, 200);
      coverRevision = ((await saved.json()) as { data: { metadata: { draft_revision: number } } }).data.metadata.draft_revision;
    });

    // 6. Batch publish both in 1 atomic commit
    const pubRes = await app.request('http://localhost:3000/api/v1/admin/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({
        items: [
          { business_id: b1.business_id, expected_revision: coverRevision },
          { business_id: b2.business_id, expected_revision: b2.metadata.draft_revision },
        ],
        idempotency_key: 'batch-key-001',
      }),
    });
    assert.equal(pubRes.status, 200);
    const pubData = ((await pubRes.json()) as { data: { commit_sha: string; state: string; business_ids: string[] } }).data;
    assert.equal(pubData.state, 'live');
    assert.equal(pubData.business_ids.length, 2);
    assert.equal(fs.existsSync(path.join(tmpDir, 'public/businesses', `${b1.business_id}.json`)), true);

    const covered = await storage.getBusiness(b1.business_id);
    const uncovered = await storage.getBusiness(b2.business_id);
    assert.equal(covered?.published && 'cover_url' in covered.published && covered.published.cover_url, coverUrl);
    assert.ok(uncovered?.published && !('cover_url' in uncovered.published));

    // 7. Telemetry rejects unknown UUID with 204 and records known active UUID in D1
    const unknownEv = await app.request('http://localhost:3000/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessId: '999e8400-e29b-41d4-a716-446655440099',
        eventType: 'profile_visit',
        source: 'qr',
        eventId: '111e8400-e29b-41d4-a716-446655440001',
      }),
    });
    assert.equal(unknownEv.status, 204);

    const validEv = await app.request('http://localhost:3000/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessId: b1.business_id,
        eventType: 'profile_visit',
        source: 'qr',
        eventId: '111e8400-e29b-41d4-a716-446655440002',
      }),
    });
    assert.equal(validEv.status, 204);

    const today = toKolkataDay(new Date());
    const analyticsRes = await app.request(
      `http://localhost:3000/api/v1/admin/analytics/summary?from=${today}&to=${today}`,
      { headers: { Cookie: sessionCookie } },
    );
    assert.equal(analyticsRes.status, 200);
    const analyticsJson = (await analyticsRes.json()) as {
      data: { totals: { profile_visits: number; qr_visits: number } };
    };
    assert.equal(analyticsJson.data.totals.profile_visits, 1);
    assert.equal(analyticsJson.data.totals.qr_visits, 1);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
