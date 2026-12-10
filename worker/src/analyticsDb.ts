import type { AnalyticsEventType } from '../../src/shared/constants';
import { ANALYTICS_TIMEZONE, LIMITS } from '../../src/shared/constants';
import type { AdminBusinessRecord, AnalyticsEventPayload } from '../../src/shared/types';
import {
  daysBetweenIsoDates,
  escapeCsvCell,
  shiftKolkataDay,
  toKolkataDay,
} from '../../src/shared/utils';

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<{ success: boolean }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

const INTERACTION_TYPES = new Set<AnalyticsEventType>([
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
]);

export function validateDateRange(from: string, to: string): { valid: boolean; error?: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return { valid: false, error: 'Dates must be in YYYY-MM-DD format' };
  }
  const span = daysBetweenIsoDates(from, to);
  if (span < 0) {
    return { valid: false, error: 'Start date must be on or before end date' };
  }
  if (span > LIMITS.ANALYTICS_MAX_DAYS) {
    return { valid: false, error: `Date range cannot exceed ${LIMITS.ANALYTICS_MAX_DAYS} days` };
  }
  return { valid: true };
}

export async function recordAnalyticsEvent(
  db: D1DatabaseLike,
  event: AnalyticsEventPayload,
  dayOverride?: string,
): Promise<void> {
  const day = dayOverride ?? toKolkataDay(new Date());
  let dimension = '';
  if (event.eventType === 'profile_visit') {
    dimension = event.source ?? 'direct';
  } else if (event.eventType === 'link_click' || event.eventType === 'review_click') {
    dimension = event.linkId ?? event.linkType ?? '';
  }

  await db
    .prepare(
      `INSERT INTO daily_metrics (day, business_id, event_type, dimension, count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day, business_id, event_type, dimension)
       DO UPDATE SET count = count + 1`,
    )
    .bind(day, event.businessId, event.eventType, dimension)
    .run();
}

export interface DailyMetricRow {
  day: string;
  business_id: string;
  event_type: AnalyticsEventType;
  dimension: string;
  count: number;
}

export async function queryAnalyticsSummary(
  db: D1DatabaseLike,
  from: string,
  to: string,
  eventType?: AnalyticsEventType,
) {
  const sql = eventType
    ? `SELECT day, business_id, event_type, dimension, count FROM daily_metrics WHERE day >= ? AND day <= ? AND event_type = ?`
    : `SELECT day, business_id, event_type, dimension, count FROM daily_metrics WHERE day >= ? AND day <= ?`;

  const stmt = eventType ? db.prepare(sql).bind(from, to, eventType) : db.prepare(sql).bind(from, to);
  const { results } = await stmt.all<DailyMetricRow>();

  let profileVisits = 0;
  let qrVisits = 0;
  let totalInteractions = 0;
  const activeBusinesses = new Set<string>();
  const dayMap = new Map<string, { visits: number; qr_visits: number; interactions: number }>();
  const typeMap = new Map<AnalyticsEventType, number>();

  // Pre-populate zeroed daily buckets across range
  const span = daysBetweenIsoDates(from, to);
  for (let i = 0; i <= span; i++) {
    const d = shiftKolkataDay(from, i);
    dayMap.set(d, { visits: 0, qr_visits: 0, interactions: 0 });
  }

  for (const row of results) {
    activeBusinesses.add(row.business_id);
    const entry = dayMap.get(row.day) ?? { visits: 0, qr_visits: 0, interactions: 0 };
    if (row.event_type === 'profile_visit') {
      profileVisits += row.count;
      entry.visits += row.count;
      if (row.dimension === 'qr') {
        qrVisits += row.count;
        entry.qr_visits += row.count;
      }
    } else if (INTERACTION_TYPES.has(row.event_type)) {
      totalInteractions += row.count;
      entry.interactions += row.count;
    }
    dayMap.set(row.day, entry);
    typeMap.set(row.event_type, (typeMap.get(row.event_type) ?? 0) + row.count);
  }

  const engagementRatio =
    profileVisits > 0 ? Number(((totalInteractions / profileVisits) * 100).toFixed(1)) : null;

  return {
    range: { from, to, timezone: ANALYTICS_TIMEZONE },
    totals: {
      profile_visits: profileVisits,
      qr_visits: qrVisits,
      total_interactions: totalInteractions,
      engagement_ratio: engagementRatio,
      active_businesses_with_traffic: activeBusinesses.size,
    },
    daily_series: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, val]) => ({ day, ...val })),
    by_event_type: Array.from(typeMap.entries())
      .map(([event_type, count]) => ({ event_type, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export async function queryAnalyticsBusinesses(
  db: D1DatabaseLike,
  from: string,
  to: string,
  records: AdminBusinessRecord[],
) {
  const { results } = await db
    .prepare(
      `SELECT business_id, event_type, dimension, SUM(count) as count
       FROM daily_metrics
       WHERE day >= ? AND day <= ?
       GROUP BY business_id, event_type, dimension`,
    )
    .bind(from, to)
    .all<{ business_id: string; event_type: AnalyticsEventType; dimension: string; count: number }>();

  const nameMap = new Map<string, { name: string; status: string }>();
  for (const rec of records) {
    const name =
      rec.draft?.business_name ??
      (rec.published && 'business_name' in rec.published ? rec.published.business_name : undefined) ??
      rec.business_id;
    const status = rec.draft?.status ?? rec.published?.status ?? 'active';
    nameMap.set(rec.business_id, { name, status });
  }

  const agg = new Map<string, { visits: number; qr_visits: number; interactions: number }>();
  for (const row of results) {
    const cur = agg.get(row.business_id) ?? { visits: 0, qr_visits: 0, interactions: 0 };
    if (row.event_type === 'profile_visit') {
      cur.visits += Number(row.count);
      if (row.dimension === 'qr') cur.qr_visits += Number(row.count);
    } else if (INTERACTION_TYPES.has(row.event_type)) {
      cur.interactions += Number(row.count);
    }
    agg.set(row.business_id, cur);
  }

  return Array.from(agg.entries())
    .map(([business_id, val]) => {
      const meta = nameMap.get(business_id);
      return {
        business_id,
        business_name: meta?.name ?? business_id,
        status: meta?.status ?? 'unknown',
        visits: val.visits,
        qr_visits: val.qr_visits,
        interactions: val.interactions,
        engagement_ratio: val.visits > 0 ? Number(((val.interactions / val.visits) * 100).toFixed(1)) : null,
      };
    })
    .sort((a, b) => b.visits - a.visits || b.interactions - a.interactions);
}

export async function queryAnalyticsBusinessDetail(
  db: D1DatabaseLike,
  businessId: string,
  from: string,
  to: string,
  record: AdminBusinessRecord | null,
) {
  const { results } = await db
    .prepare(
      `SELECT day, business_id, event_type, dimension, count
       FROM daily_metrics
       WHERE business_id = ? AND day >= ? AND day <= ?`,
    )
    .bind(businessId, from, to)
    .all<DailyMetricRow>();

  const profile =
    record?.draft ?? (record?.published && 'links' in record.published ? record.published : null);
  const businessName =
    profile?.business_name ??
    (record?.published && 'business_name' in record.published ? record.published.business_name : undefined) ??
    businessId;

  const span = daysBetweenIsoDates(from, to);
  const dayMap = new Map<string, { visits: number; qr_visits: number; interactions: number }>();
  for (let i = 0; i <= span; i++) {
    dayMap.set(shiftKolkataDay(from, i), { visits: 0, qr_visits: 0, interactions: 0 });
  }

  let visits = 0;
  let qrVisits = 0;
  let interactions = 0;
  const typeTotals = new Map<string, number>();
  const linkTotals = new Map<string, number>();

  for (const row of results) {
    const entry = dayMap.get(row.day) ?? { visits: 0, qr_visits: 0, interactions: 0 };
    if (row.event_type === 'profile_visit') {
      visits += row.count;
      entry.visits += row.count;
      if (row.dimension === 'qr') {
        qrVisits += row.count;
        entry.qr_visits += row.count;
      }
    } else if (INTERACTION_TYPES.has(row.event_type)) {
      interactions += row.count;
      entry.interactions += row.count;
    }
    dayMap.set(row.day, entry);
    typeTotals.set(row.event_type, (typeTotals.get(row.event_type) ?? 0) + row.count);
    if ((row.event_type === 'link_click' || row.event_type === 'review_click') && row.dimension) {
      linkTotals.set(row.dimension, (linkTotals.get(row.dimension) ?? 0) + row.count);
    }
  }

  const linkLookup = new Map((profile?.links ?? []).map((l) => [l.id, l]));
  const linkBreakdown = Array.from(linkTotals.entries())
    .map(([linkId, clicks]) => {
      const found = linkLookup.get(linkId);
      return {
        link_id: linkId,
        label: found ? found.label : `Deleted link (${linkId.slice(0, 8)})`,
        link_type: found ? found.type : 'custom',
        clicks,
        deleted: !found,
      };
    })
    .sort((a, b) => b.clicks - a.clicks);

  return {
    business_id: businessId,
    business_name: businessName,
    range: { from, to, timezone: ANALYTICS_TIMEZONE },
    totals: {
      visits,
      qr_visits: qrVisits,
      interactions,
      engagement_ratio: visits > 0 ? Number(((interactions / visits) * 100).toFixed(1)) : null,
    },
    daily_series: Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, val]) => ({ day, ...val })),
    by_event_type: Array.from(typeTotals.entries())
      .map(([event_type, count]) => ({ event_type, count }))
      .sort((a, b) => b.count - a.count),
    link_breakdown: linkBreakdown,
  };
}

export async function exportAnalyticsCsv(
  db: D1DatabaseLike,
  from: string,
  to: string,
  records: AdminBusinessRecord[],
  businessId?: string,
): Promise<string> {
  const sql = businessId
    ? `SELECT day, business_id, event_type, dimension, count FROM daily_metrics WHERE day >= ? AND day <= ? AND business_id = ? ORDER BY day DESC, business_id, event_type`
    : `SELECT day, business_id, event_type, dimension, count FROM daily_metrics WHERE day >= ? AND day <= ? ORDER BY day DESC, business_id, event_type`;
  const stmt = businessId ? db.prepare(sql).bind(from, to, businessId) : db.prepare(sql).bind(from, to);
  const { results } = await stmt.all<DailyMetricRow>();

  const nameLookup = new Map<string, string>();
  for (const r of records) {
    const name =
      r.draft?.business_name ??
      (r.published && 'business_name' in r.published ? r.published.business_name : undefined) ??
      r.business_id;
    nameLookup.set(r.business_id, name);
  }

  const lines = [['day_ist', 'business_id', 'business_name', 'event_type', 'dimension', 'count'].map(escapeCsvCell).join(',')];
  for (const row of results) {
    lines.push(
      [
        row.day,
        row.business_id,
        nameLookup.get(row.business_id) ?? row.business_id,
        row.event_type,
        row.dimension,
        row.count,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\r\n');
}

export async function estimateD1WritesToday(db: D1DatabaseLike): Promise<number> {
  try {
    const today = toKolkataDay(new Date());
    const row = await db
      .prepare(`SELECT COALESCE(SUM(count), 0) as total FROM daily_metrics WHERE day = ?`)
      .bind(today)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}
