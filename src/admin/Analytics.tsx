import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { shiftKolkataDay, toKolkataDay } from '@shared/utils';
import {
  adminApi,
  type AnalyticsBusinessDetail,
  type AnalyticsBusinessRow,
  type AnalyticsSummaryResponse,
} from '@/services/api';
import { useAdmin } from './AdminContext';

export function AdminAnalyticsPage() {
  const { notify } = useAdmin();
  const today = toKolkataDay(new Date());

  const [preset, setPreset] = useState<'today' | '7d' | '30d' | '90d' | 'custom'>('30d');
  const [from, setFrom] = useState(() => shiftKolkataDay(today, -29));
  const [to, setTo] = useState(today);
  const [summary, setSummary] = useState<AnalyticsSummaryResponse | null>(null);
  const [businesses, setBusinesses] = useState<AnalyticsBusinessRow[]>([]);
  const [detail, setDetail] = useState<AnalyticsBusinessDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const applyPreset = (p: 'today' | '7d' | '30d' | '90d') => {
    setPreset(p);
    setTo(today);
    if (p === 'today') setFrom(today);
    else if (p === '7d') setFrom(shiftKolkataDay(today, -6));
    else if (p === '30d') setFrom(shiftKolkataDay(today, -29));
    else setFrom(shiftKolkataDay(today, -89));
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, b] = await Promise.all([
        adminApi.getAnalyticsSummary(from, to),
        adminApi.getAnalyticsBusinesses(from, to),
      ]);
      setSummary(s);
      setBusinesses(b.items);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDrilldown = async (businessId: string) => {
    try {
      const d = await adminApi.getAnalyticsBusinessDetail(businessId, from, to);
      setDetail(d);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load business analytics');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Aggregate daily counts in <span className="font-mono text-xs">Asia/Kolkata</span> timezone. Unique visitors, verified UPI payments, and revenue are not tracked.
          </p>
        </div>

        <a
          href={adminApi.getAnalyticsExportUrl(from, to)}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white text-xs font-medium text-slate-800 inline-flex items-center gap-2"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export CSV</span>
        </a>
      </div>

      {/* Date Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {([
            ['today', 'Today'],
            ['7d', '7 Days'],
            ['30d', '30 Days'],
            ['90d', '90 Days'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                preset === key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            aria-label="Analytics start date"
            value={from}
            max={to}
            onChange={(e) => {
              setPreset('custom');
              setFrom(e.target.value);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 font-mono"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            aria-label="Analytics end date"
            value={to}
            min={from}
            max={today}
            onChange={(e) => {
              setPreset('custom');
              setTo(e.target.value);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 font-mono"
          />
        </div>
      </div>

      {/* Summary Metrics */}
      {loading || !summary ? (
        <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-slate-200 rounded-2xl p-5 bg-white">
              <p className="text-xs font-medium text-slate-500">Profile Visits (Approx.)</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">{summary.totals.profile_visits}</p>
              <p className="text-xs text-slate-400 mt-1">Not unique individuals</p>
            </div>
            <div className="border border-slate-200 rounded-2xl p-5 bg-white">
              <p className="text-xs font-medium text-slate-500">QR-Attributed Visits</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">{summary.totals.qr_visits}</p>
              <p className="text-xs text-slate-400 mt-1">Loaded with ?src=qr</p>
            </div>
            <div className="border border-slate-200 rounded-2xl p-5 bg-white">
              <p className="text-xs font-medium text-slate-500">Total Interactions</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">{summary.totals.total_interactions}</p>
              <p className="text-xs text-slate-400 mt-1">Links, calls, shares, UPI attempts</p>
            </div>
            <div className="border border-slate-200 rounded-2xl p-5 bg-white">
              <p className="text-xs font-medium text-slate-500">Engagement Ratio</p>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
                {summary.totals.engagement_ratio !== null ? `${summary.totals.engagement_ratio}%` : 'N/A'}
              </p>
              <p className="text-xs text-slate-400 mt-1">Interactions / visits (can exceed 100%)</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 border border-slate-200 rounded-2xl bg-white p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Daily Traffic & Interactions (IST)</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={summary.daily_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="visits" name="Profile Visits" stroke="#0f172a" strokeWidth={2} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="qr_visits" name="QR Visits" stroke="#059669" strokeWidth={2} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="interactions" name="Interactions" stroke="#2563eb" strokeWidth={2} dot={{ r: 2.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-2xl bg-white p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Breakdown by Event Type</h2>
              {summary.by_event_type.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No events recorded in this range.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.by_event_type} barCategoryGap="30%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="event_type" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#0f172a" radius={[6, 6, 0, 0]} maxBarSize={48} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Per-Business Table */}
          <div className="border border-slate-200 rounded-2xl bg-white overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Per-Business Metrics</h2>
            </div>
            {businesses.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No business traffic recorded in selected range.</div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Business</th>
                    <th className="py-3 px-4 text-right">Visits</th>
                    <th className="py-3 px-4 text-right">QR Visits</th>
                    <th className="py-3 px-4 text-right">Interactions</th>
                    <th className="py-3 px-4 text-right">Engagement</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {businesses.map((row) => (
                    <tr key={row.business_id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.business_name}</div>
                        <div className="text-xs font-mono text-slate-400">{row.business_id}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{row.visits}</td>
                      <td className="py-3 px-4 text-right font-mono">{row.qr_visits}</td>
                      <td className="py-3 px-4 text-right font-mono">{row.interactions}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {row.engagement_ratio !== null ? `${row.engagement_ratio}%` : 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void openDrilldown(row.business_id)}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                        >
                          Drilldown
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* Business Drilldown */}
      {detail && (
        <section className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{detail.business_name} — Link Breakdown</h2>
              <p className="text-xs font-mono text-slate-500">
                {detail.range.from} to {detail.range.to} ({detail.range.timezone})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
            >
              Close
            </button>
          </div>
          {detail.link_breakdown.length === 0 ? (
            <p className="text-xs text-slate-500">No link clicks recorded in this date range.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {detail.link_breakdown.map((l) => (
                <div key={l.link_id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-slate-900">{l.label}</span>
                    <span className="text-slate-400 ml-2">
                      ({l.link_type}{l.deleted ? ', deleted from current profile' : ''})
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900">{l.clicks} clicks</span>
                </div>
              ))}
            </div>
          )}
          {(() => {
            const PAYMENT_LABELS: Record<string, string> = {
              upi_intent: 'Pay with UPI tapped',
              upi_copy: 'UPI ID copied',
              merchant_qr_reveal: 'Merchant QR opened',
              payment_link_click: 'Payment link clicked',
            };
            const rows = detail.by_event_type.filter((e) => PAYMENT_LABELS[e.event_type]);
            if (rows.length === 0) return null;
            return (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-700 mb-2">Payment Card Activity</p>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {rows.map((e) => (
                    <div key={e.event_type} className="px-4 py-3 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900">{PAYMENT_LABELS[e.event_type]}</span>
                      <span className="font-mono font-semibold text-slate-900">{e.count} times</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>
      )}
    </div>
  );
}
