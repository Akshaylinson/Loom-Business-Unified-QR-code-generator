import { useEffect, useState } from 'react';
import { AccessBreakdown } from './AccessBreakdown';
import type { AccessSource } from '@shared/nfc';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Legend,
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
  const [source,setSource] = useState<AccessSource | ''>('');
  const [businessId,setBusinessId] = useState('');
  const [month,setMonth] = useState('');
  const [loading, setLoading] = useState(true);

  const applyPreset = (p: 'today' | '7d' | '30d' | '90d') => {
    setMonth('');setPreset(p);
    setTo(today);
    if (p === 'today') setFrom(today);
    else if (p === '7d') setFrom(shiftKolkataDay(today, -6));
    else if (p === '30d') setFrom(shiftKolkataDay(today, -29));
    else setFrom(shiftKolkataDay(today, -89));
  };

  useEffect(() => {
    let active=true;
    setLoading(true); setSummary(null); setBusinesses([]);
    Promise.all([adminApi.getAnalyticsSummary(from,to,undefined,source || undefined),
      adminApi.getAnalyticsBusinesses(from,to,source || undefined)]).then(([summary,rows])=>{
      if(active) {setSummary(summary);setBusinesses(rows.items);}
    }).catch(error=>{if(active) notify('error',error.message);}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[from,to,source,notify]);

  useEffect(()=>{
    let active=true;
    setDetail(null);
    if(businessId) adminApi.getAnalyticsBusinessDetail(businessId,from,to,source || undefined).then(report=>{
      if(active)setDetail(report);
    }).catch(error=>{if(active)notify('error',error.message);});
    return ()=>{active=false;};
  },[businessId,from,to,source,notify]);

  function selectMonth(value:string) {
    setMonth(value);
    if(!/^\d{4}-\d{2}$/.test(value)) return;
    const [year,m] = value.split('-').map(Number);
    const last=new Date(Date.UTC(year!,m!,0)).toISOString().slice(0,10);
    setPreset('custom');setFrom(value+'-01');setTo(last>today?today:last);
  }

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
          href={adminApi.getAnalyticsExportUrl(from, to, undefined, source || undefined)}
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
              setMonth('');setPreset('custom');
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
              setMonth('');setPreset('custom');
              setTo(e.target.value);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 font-mono"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label>Access source <select className="rounded-lg border p-2" value={source} onChange={e=>setSource(e.target.value as AccessSource | '')}>
          <option value="">All sources</option><option value="qr">QR</option><option value="nfc">NFC</option><option value="other">Other or unspecified</option>
        </select></label>
        <label>Reporting month <input type="month" className="rounded-lg border p-2" value={month} max={today.slice(0,7)} onChange={e=>selectMonth(e.target.value)}/></label>
      </div>
      {summary && !summary.analytics_enabled && <p role="status" className="text-sm text-amber-800">Analytics collection is disabled or unavailable. Figures reflect available records.</p>}
      {/* Summary Metrics */}
      {!loading && !summary ? <p role="alert">Analytics could not be loaded for this range.</p> : loading || !summary ? (
        <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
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
            {[['NFC visits',summary.totals.nfc_visits],['Other visits',summary.totals.other_visits]].map(([name,value])=>(
              <div key={name} className="border border-slate-200 rounded-2xl p-5 bg-white"><p className="text-xs text-slate-500">{name}</p><strong className="text-2xl">{value}</strong></div>
            ))}
          </div>
          <AccessBreakdown totals={summary.totals}/>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 border border-slate-200 rounded-2xl bg-white p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Daily Traffic & Interactions (IST)</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={summary.daily_series}>
                    <Legend />
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="visits" name="Profile Visits" stroke="#0f172a" strokeWidth={2} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="qr_visits" name="QR Visits" stroke="#059669" strokeWidth={2} dot={{ r: 2.5 }} />
                    <Line type="monotone" dataKey="nfc_visits" name="NFC Visits" stroke="#5816b5" strokeWidth={2} />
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
                    <th className="py-3 px-4 text-right">NFC</th><th className="py-3 px-4 text-right">Other</th>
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
                      <td className="py-3 px-4 text-right">{row.nfc_visits}</td><td className="py-3 px-4 text-right">{row.other_visits}</td>
                      <td className="py-3 px-4 text-right font-mono">{row.interactions}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {row.engagement_ratio !== null ? `${row.engagement_ratio}%` : 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setBusinessId(row.business_id)}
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
        <section id="loom-insights" className="border border-violet-200 rounded-2xl bg-violet-50 p-6 space-y-4 text-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Loom Monthly Insights · {detail.business_name}</h2>
              <p className="text-xs font-mono text-slate-500">
                {detail.range.from} to {detail.range.to} ({detail.range.timezone}) · {source || 'All sources'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBusinessId('')}
              className="no-print px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{[
            ['Profile visits',detail.totals.visits],['QR visits',detail.totals.qr_visits],['NFC visits',detail.totals.nfc_visits],
            ['Other visits',detail.totals.other_visits],['Interactions',detail.totals.interactions],['Engagement',detail.totals.engagement_ratio==null?'N/A':detail.totals.engagement_ratio+'%'],
          ].map(([name,value])=><div key={name} className="rounded-xl bg-white p-3"><p className="text-xs">{name}</p><strong className="text-xl text-[#5816B5]">{value}</strong></div>)}</div>
          <p className="text-xs">Engagement measures interactions per visit. Source-specific ratios are unavailable where unattributed interactions could affect the result.</p>
          <AccessBreakdown totals={detail.totals}/>
          <div className="flex gap-4 no-print text-sm"><button className="underline" onClick={()=>window.print()}>Print / save report</button>
            <a className="underline" href={adminApi.getAnalyticsExportUrl(from,to,detail.business_id,source || undefined)}>Export business CSV</a></div>
          <h3 className="text-sm font-semibold">Connection activity</h3>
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
            if (rows.length === 0) return <p className="text-sm">Payment interactions · 0</p>;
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
          <p className="text-sm">Guest Wi-Fi password copies · {detail.by_event_type.find(e=>e.event_type==='wifi_copy')?.count ?? 0}</p>
          {detail.tag_breakdown.length>0 && <div className="overflow-x-auto"><h3 className="font-semibold">NFC tag performance</h3>
            <table className="w-full text-left text-xs"><thead><tr>{['Tag','Label','Placement','Product','Status','Visits','Last visit (IST)'].map(v=><th className="p-2" key={v}>{v}</th>)}</tr></thead>
              <tbody>{detail.tag_breakdown.map(t=><tr key={t.id}>{[t.id,t.label,t.placement,t.product,t.status,t.visits,t.last_visit?new Date(t.last_visit).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'].map((v,i)=><td key={i} className="p-2">{v}</td>)}</tr>)}</tbody></table></div>}
          <footer className="text-xs text-[#5816B5]">Developed by Codeless Technologies</footer>
        </section>
      )}
    </div>
  );
}
