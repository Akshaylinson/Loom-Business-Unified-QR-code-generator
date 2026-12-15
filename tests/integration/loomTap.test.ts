import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LocalSqliteD1 } from '../../server/localSqliteD1';
import { DEFAULT_PUBLIC_ORIGIN } from '../../src/shared/constants';
import { buildCanonicalProfileUrl, toKolkataDay } from '../../src/shared/utils';
import { AnalyticsEventSchema } from '../../src/shared/schemas';
import { CHIP_BYTES, ndefBytes, nfcDestination } from '../../src/shared/nfc';
import {
  queryAnalyticsBusinessDetail,
  queryAnalyticsSummary,
  queryAnalyticsBusinesses,
  recordAnalyticsEvent,
  validateDateRange,
  exportAnalyticsCsv,
} from '../../worker/src/analyticsDb';
import { registerTag, updateTag } from '../../worker/src/nfcInventory';
import { createLoomApp } from '../../worker/src/app';
import { LocalFilesystemStorageAdapter } from '../../server/localAdapter';

const business = '550e8400-e29b-41d4-a716-446655440000';
const other = '660e8400-e29b-41d4-a716-446655440001';
const origin = DEFAULT_PUBLIC_ORIGIN;
const day = '2026-12-14';

test('NDEF budget includes UTF-8 bytes, header, length boundaries and Type 2 overhead', () => {
  const url = nfcDestination(origin, business, 'NFC-ABCDEF123456');
  assert.equal(new URL(url).pathname, new URL(buildCanonicalProfileUrl(origin, business, 'qr')).pathname);
  assert.equal(buildCanonicalProfileUrl(origin, business, 'qr'), origin + '/b/' + business + '?src=qr');
  assert.equal(new URL(url).search, '?src=nfc&tag=NFC-ABCDEF123456');
  assert.equal(nfcDestination(origin, business), origin + '/b/' + business + '?src=nfc');
  assert.ok(ndefBytes(url) <= CHIP_BYTES.NTAG213 && ndefBytes(url) > url.length);
  assert.ok(ndefBytes(url + 'x'.repeat(30)) > 144);
  assert.ok(ndefBytes('x'.repeat(255)) > ndefBytes('x'.repeat(254)) + 1);
  assert.ok(ndefBytes('é') > ndefBytes('e'));
  for (const bad of ['http://example.com', 'https://admin:pass@example.com', 'https://example.com/path'])
    assert.throws(() => nfcDestination(bad, business));
  assert.throws(() => nfcDestination(origin, 'invalid'));
  assert.throws(() => nfcDestination(origin, business, '?bad'));
  assert.equal(
    AnalyticsEventSchema.safeParse({
      businessId: business,
      eventType: 'profile_visit',
      source: 'fake',
      eventId: crypto.randomUUID(),
    }).success,
    false,
  );
  assert.equal(toKolkataDay(new Date('2026-12-13T18:30:00Z')), day);
  assert.equal(validateDateRange('2026-13-40', day).valid, false);
});

test('migration preserves old rows; tag transitions, receipts, source reports and exports agree', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-tap-db-'));
  const file = path.join(dir, 'metrics.sqlite');
  const first = path.resolve('worker/migrations/0001_analytics.sql');
  const original = new DatabaseSync(file);
  original.exec(fs.readFileSync(first, 'utf8'));
  original
    .prepare('INSERT INTO daily_metrics VALUES(?,?,?,?,?)')
    .run(day, business, 'profile_visit', 'qr', 3);
  original
    .prepare('INSERT INTO daily_metrics VALUES(?,?,?,?,?)')
    .run(day, business, 'profile_visit', 'share', 2);
  original
    .prepare('INSERT INTO daily_metrics VALUES(?,?,?,?,?)')
    .run(day, business, 'link_click', 'old-link', 1);
  original.close();
  const db = new LocalSqliteD1(file, first);
  try {
    const input = {
      requestId: crypto.randomUUID(),
      label: 'Front desk',
      product: 'NFC sticker' as const,
      chip: 'NTAG213' as const,
      placement: 'Reception',
      notes: 'private',
      unit_cost_inr: null,
    };
    let tag = (await registerTag(db, origin, business, input))!;
    assert.equal((await registerTag(db, origin, business, input))?.id, tag.id);
    const manual = (await registerTag(db, origin, business, { ...input, requestId: crypto.randomUUID() }))!;
    assert.notEqual(manual.id, tag.id);
    assert.equal(await updateTag(db, origin, other, tag.id, { action: 'write', revision: 1 }), null);
    assert.equal(
      await updateTag(db, origin, business, tag.id, {
        action: 'lock',
        revision: 1,
        observed: tag.destination,
      }),
      null,
    );
    tag = (await updateTag(db, origin, business, tag.id, { action: 'write', revision: 1 }))!;
    assert.equal(
      await updateTag(db, origin, business, tag.id, {
        action: 'verify',
        revision: tag.revision,
        observed: 'mismatch',
      }),
      null,
    );
    tag = (await updateTag(db, origin, business, tag.id, {
      action: 'verify',
      revision: tag.revision,
      observed: tag.destination,
    }))!;
    const byHand = (await updateTag(db, origin, business, manual.id, {
      action: 'manual',
      revision: 1,
      observed: manual.destination,
    }))!;
    assert.equal(byHand.verification, 'manual');
    assert.equal(
      await updateTag(db, origin, business, manual.id, {
        action: 'lock',
        revision: byHand.revision,
        observed: manual.destination,
      }),
      null,
    );
    for (const action of ['lock', 'distribute', 'deactivate'] as const) {
      tag = (await updateTag(db, origin, business, tag.id, {
        action,
        revision: tag.revision,
        observed: tag.destination,
      }))!;
    }
    assert.equal(tag.status, 'inactive');
    assert.equal(tag.locked, 1);
    const visit = {
      businessId: business,
      eventType: 'profile_visit' as const,
      source: 'nfc' as const,
      eventId: crypto.randomUUID(),
      tagId: tag.id,
    };
    await Promise.all([recordAnalyticsEvent(db, visit, day), recordAnalyticsEvent(db, visit, day)]);
    await recordAnalyticsEvent(
      db,
      { ...visit, eventId: crypto.randomUUID(), tagId: 'NFC-FFFFFFFFFFFF' },
      day,
    );
    await recordAnalyticsEvent(db, { ...visit, eventId: crypto.randomUUID(), businessId: other }, day);
    await recordAnalyticsEvent(db, { ...visit, eventId: crypto.randomUUID(), eventType: 'upi_intent' }, day);
    await recordAnalyticsEvent(
      db,
      { ...visit, eventId: crypto.randomUUID(), eventType: 'wifi_copy', linkId: business },
      day,
    );
    await recordAnalyticsEvent(db, { ...visit, eventId: crypto.randomUUID() }, '2026-12-15');
    const summary = await queryAnalyticsSummary(db, day, day);
    assert.deepEqual(
      [
        summary.totals.profile_visits,
        summary.totals.qr_visits,
        summary.totals.nfc_visits,
        summary.totals.other_visits,
      ],
      [8, 3, 3, 2],
    );
    assert.equal(summary.totals.total_interactions, 2);
    const filtered = await queryAnalyticsSummary(db, day, day, undefined, 'other');
    assert.equal(filtered.totals.engagement_ratio, null);
    assert.equal((await queryAnalyticsSummary(db, day, day, undefined, 'qr')).totals.engagement_ratio, null);
    const detail = await queryAnalyticsBusinessDetail(db, business, day, day, null, 'nfc');
    assert.equal(detail.totals.visits, 2);
    assert.equal(detail.totals.engagement_ratio, 50);
    assert.equal(detail.tag_breakdown.find((r) => r.id === tag.id)?.visits, 1);
    assert.ok(detail.tag_breakdown.find((r) => r.id === tag.id)?.last_visit);
    assert.equal(detail.by_event_type.find((r) => r.event_type === 'wifi_copy')?.count, 1);
    const table = await queryAnalyticsBusinesses(db, day, day, [], 'nfc');
    assert.equal(table.find((r) => r.business_id === business)?.visits, 2);
    const csv = await exportAnalyticsCsv(db, day, day, [], business, 'nfc');
    assert.ok(csv.includes('upi_intent') && !csv.includes('old-link'));
    assert.equal(
      (await db.prepare('SELECT SUM(count) AS n FROM daily_metrics').first<{ n: number }>())?.n,
      6,
    );
    const v2 = fs.readFileSync(path.resolve('worker/migrations/0002_loom_tap.sql'), 'utf8');
    const replay = new DatabaseSync(file);
    replay.exec(v2);
    replay.close();
    assert.equal((await queryAnalyticsSummary(db, day, day)).totals.profile_visits, 8);
  } finally {
    db.close();
    fs.rmSync(dir, { force: true, recursive: true });
  }
});

test('unavailable inventory and telemetry storage cannot expose tags or block a visitor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-tap-offline-'));
  try {
    const storage = new LocalFilesystemStorageAdapter(dir);
    storage.isPublishedBusinessValidForTelemetry = async () => {
      throw Error('offline');
    };
    const app = createLoomApp(() => ({
      storage,
      analyticsDb: {
        prepare() {
          throw Error('offline');
        },
      },
      sessionSecret: 'testing-in-an-isolated-fixture-01234',
      adminUsername: 'test',
      adminPasswordHash: null,
      publicOrigin: origin,
      productionBranch: 'main',
      draftBranch: 'draft',
      analyticsEnabled: true,
      githubConfigured: false,
      cloudflarePagesConfigured: false,
    }));
    for (const method of ['GET', 'POST', 'PATCH'])
      assert.equal(
        (await app.request('http://localhost/api/v1/admin/businesses/' + business + '/tags', { method }))
          .status,
        401,
      );
    const event = {
      businessId: business,
      eventId: crypto.randomUUID(),
      source: 'nfc',
      eventType: 'profile_visit',
    };
    const response = await app.request('http://localhost/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
    assert.equal(response.status, 204);
  } finally {
    fs.rmSync(dir, { force: true, recursive: true });
  }
});
