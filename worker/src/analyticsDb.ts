import type { AnalyticsEventType } from '../../src/shared/constants';
import { ANALYTICS_TIMEZONE, LIMITS } from '../../src/shared/constants';
import type { AdminBusinessRecord, AnalyticsEventPayload } from '../../src/shared/types';
import { daysBetweenIsoDates, escapeCsvCell, shiftKolkataDay, toKolkataDay } from '../../src/shared/utils';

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
  if (
    [from, to].some((day) => {
      const at = Date.parse(day + 'T00:00:00Z');
      return !Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== day;
    })
  ) {
    return { valid: false, error: 'Invalid calendar date' };
  }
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
  } else if (['link_click', 'review_click', 'wifi_copy'].includes(event.eventType)) {
    dimension = event.linkId ?? event.linkType ?? '';
  }

  const source =
    !event.source && event.eventType !== 'profile_visit'
      ? 'unknown'
      : event.source === 'nfc' || event.source === 'qr'
        ? event.source
        : 'other';
  await db
    .prepare(
      `INSERT INTO incoming_metric
    (id,day,business_id,event_type,dimension,source,tag_id,last_at) VALUES (?,?,?,?,?,?,?,?)`,
    )
    .bind(
      event.eventId,
      day,
      event.businessId,
      event.eventType,
      dimension,
      source,
      event.tagId ?? '',
      new Date().toISOString(),
    )
    .run();
}

export interface DailyMetricRow {
  day: string;
  business_id: string;
  event_type: AnalyticsEventType;
  dimension: string;
  count: number;
  source: string;
}

interface ReportFilter {
  businessId?: string;
  source?: string;
  eventType?: string;
}

async function readMetrics(
  db: D1DatabaseLike,
  from: string,
  to: string,
  filter: ReportFilter,
  grain: 'detail' | 'daily' | 'business' = 'detail',
) {
  const where = ['day >= ?', 'day <= ?'];
  const params = [from, to];
  for (const [column, value] of [
    ['business_id', filter.businessId],
    ['source', filter.source],
    ['event_type', filter.eventType],
  ] as const) {
    if (value) {
      where.push(column + ' = ?');
      params.push(value);
    }
  }
  // Avoid returning individual link/day buckets for a portfolio-level business total.
  const dayColumn = grain === 'business' ? "'' AS day" : 'day';
  const dimensionColumn = grain === 'detail' ? 'dimension' : "'' AS dimension";
  const grouping = ['business_id', 'event_type', 'source'];
  if (grain !== 'business') grouping.push('day');
  if (grain === 'detail') grouping.push('dimension');
  const query = `SELECT ${dayColumn},business_id,event_type,${dimensionColumn},source,SUM(count) AS count
    FROM reporting_metrics WHERE ${where.join(' AND ')}
    GROUP BY ${grouping.join(',')} ORDER BY day DESC`;
  return (
    await db
      .prepare(query)
      .bind(...params)
      .all<DailyMetricRow>()
  ).results;
}

// A source filter hides unattributed interactions from the numerator. Check the
// unfiltered range before publishing a ratio, including during mixed-client rollouts.
async function attributionGaps(db: D1DatabaseLike, from: string, to: string, source?: string, businessId?: string) {
  if (!source) return new Set<string>();
  const table = source === 'nfc' ? 'attributed_metrics' : 'reporting_metrics';
  const missing = source === 'nfc' ? "source='unknown'" : 'legacy_interaction=1';
  const query = `SELECT DISTINCT business_id FROM ${table} WHERE day BETWEEN ? AND ? AND ${missing}
    AND event_type <> 'wifi_copy' ${businessId ? 'AND business_id=?' : ''}`;
  const args = businessId ? [from,to,businessId] : [from,to];
  const {results} = await db.prepare(query).bind(...args).all<{business_id:string}>();
  return new Set(results.map(row=>row.business_id));
}

function emptyTotals() {
  return { visits: 0, qr_visits: 0, nfc_visits: 0, other_visits: 0, interactions: 0 };
}
function addRow(totals: ReturnType<typeof emptyTotals>, row: DailyMetricRow) {
  if (row.event_type === 'profile_visit') {
    totals.visits += row.count;
    if (row.source === 'qr') totals.qr_visits += row.count;
    else if (row.source === 'nfc') totals.nfc_visits += row.count;
    else totals.other_visits += row.count;
  } else if (INTERACTION_TYPES.has(row.event_type)) {
    totals.interactions += row.count;
  }
}
function ratio(totals: ReturnType<typeof emptyTotals>, unknownSource: boolean) {
  return totals.visits && !unknownSource
    ? Number(((100 * totals.interactions) / totals.visits).toFixed(1))
    : null;
}
function summarize(rows: DailyMetricRow[], from: string, to: string, incomplete: boolean) {
  const totals = emptyTotals();
  const days = new Map<string, ReturnType<typeof emptyTotals>>();
  const events = new Map<string, number>();
  for (let i = 0; i <= daysBetweenIsoDates(from, to); i++) days.set(shiftKolkataDay(from, i), emptyTotals());
  for (const row of rows) {
    addRow(totals, row);
    addRow(days.get(row.day)!, row);
    events.set(row.event_type, (events.get(row.event_type) ?? 0) + row.count);
  }
  return {
    totals: {
      ...totals,
      engagement_ratio: ratio(totals, incomplete),
    },
    range: { from, to, timezone: ANALYTICS_TIMEZONE },
    daily_series: Array.from(days, ([day, value]) => ({ day, ...value })),
    by_event_type: Array.from(events, ([event_type, count]) => ({ event_type, count })).sort(
      (a, b) => b.count - a.count,
    ),
  };
}
export async function queryAnalyticsSummary(
  db: D1DatabaseLike,
  from: string,
  to: string,
  eventType?: AnalyticsEventType,
  source?: string,
) {
  const rows = await readMetrics(db, from, to, { eventType, source }, 'daily');
  const gaps = await attributionGaps(db,from,to,source);
  const result = summarize(rows, from, to, !!eventType || gaps.size > 0);
  return {
    ...result,
    totals: {
      ...result.totals,
      profile_visits: result.totals.visits,
      total_interactions: result.totals.interactions,
      active_businesses_with_traffic: new Set(rows.map((r) => r.business_id)).size,
    },
  };
}
function businessName(record?: AdminBusinessRecord | null) {
  return record?.draft?.business_name ?? record?.published?.business_name ?? record?.business_id;
}
export async function queryAnalyticsBusinesses(
  db: D1DatabaseLike,
  from: string,
  to: string,
  records: AdminBusinessRecord[],
  source?: string,
) {
  const rows = await readMetrics(db, from, to, { source }, 'business');
  const names = new Map(records.map((r) => [r.business_id, r]));
  const totals = new Map(records.map((r) => [r.business_id, emptyTotals()]));
  const unknown = await attributionGaps(db,from,to,source);
  for (const row of rows) {
    const sum = totals.get(row.business_id) ?? emptyTotals();
    addRow(sum, row);
    totals.set(row.business_id, sum);
  }
  return Array.from(totals, ([business_id, sum]) => {
    const record = names.get(business_id);
    return {
      business_id,
      business_name: businessName(record) ?? business_id,
      status: record?.draft?.status ?? record?.published?.status ?? 'unknown',
      ...sum,
      engagement_ratio: ratio(sum, unknown.has(business_id)),
    };
  }).sort((a, b) => b.visits - a.visits || b.interactions - a.interactions);
}
export async function queryAnalyticsBusinessDetail(
  db: D1DatabaseLike,
  businessId: string,
  from: string,
  to: string,
  record: AdminBusinessRecord | null,
  source?: string,
) {
  const rows = await readMetrics(db, from, to, { businessId, source });
  const profile =
    record?.draft ?? (record?.published && 'links' in record.published ? record.published : null);
  const links = new Map(profile?.links.map((l) => [l.id, l]));
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (['link_click', 'review_click', 'wifi_copy'].includes(row.event_type) && row.dimension) {
      counts.set(row.dimension, (counts.get(row.dimension) ?? 0) + row.count);
    }
  }
  const tagRows = await db
    .prepare(
      `SELECT t.id,t.label,t.product,t.placement,t.status,
    COALESCE(SUM(m.count),0) AS visits,MAX(m.last_at) AS last_visit FROM nfc_tags t
    LEFT JOIN attributed_metrics m ON m.tag_id=t.id AND m.business_id=t.business_id AND m.day BETWEEN ? AND ?
      AND m.event_type='profile_visit' AND m.source='nfc' AND ? IN ('all','nfc')
    WHERE t.business_id=? GROUP BY t.id ORDER BY visits DESC,t.created_at`,
    )
    .bind(from, to, source ?? 'all', businessId)
    .all();
  return {
    ...summarize(rows, from, to, (await attributionGaps(db,from,to,source,businessId)).size > 0),
    business_id: businessId,
    business_name: businessName(record) ?? businessId,
    tag_breakdown: tagRows.results,
    link_breakdown: Array.from(counts, ([link_id, clicks]) => {
      const link = links.get(link_id);
      return {
        link_id,
        label: link?.label ?? `Deleted link (${link_id.slice(0, 8)})`,
        link_type: link?.type ?? 'custom',
        clicks,
        deleted: !link,
      };
    }).sort((a, b) => b.clicks - a.clicks),
  };
}
export async function exportAnalyticsCsv(
  db: D1DatabaseLike,
  from: string,
  to: string,
  records: AdminBusinessRecord[],
  businessId?: string,
  source?: string,
) {
  const rows = await readMetrics(db, from, to, { businessId, source });
  const names = new Map(records.map((r) => [r.business_id, businessName(r)]));
  const lines = [
    ['day_ist', 'business_id', 'business_name', 'event_type', 'dimension', 'count', 'source'].join(','),
  ];
  for (const r of rows)
    lines.push(
      [
        r.day,
        r.business_id,
        names.get(r.business_id) ?? r.business_id,
        r.event_type,
        r.dimension,
        r.count,
        r.source,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  return lines.join('\r\n');
}

export async function estimateD1WritesToday(db: D1DatabaseLike): Promise<number> {
  try {
    const today = toKolkataDay(new Date());
    const row = await db
      .prepare(
        `SELECT (SELECT COALESCE(SUM(count),0) FROM daily_metrics WHERE day=?1)
        + 2*(SELECT COALESCE(SUM(count),0) FROM attributed_metrics WHERE day=?1) AS total`,
      )
      .bind(today)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}
