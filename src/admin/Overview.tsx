import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { adminApi, type OverviewStats } from '@/services/api';

export function AdminOverviewPage() {
  const [data, setData] = useState<OverviewStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi
      .getOverview()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load overview'));
  }, []);

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-8 w-48 bg-slate-100 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const c = data.counts;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Published counts are separated from unpublished draft changes.
          </p>
        </div>
        {c.pending_drafts > 0 && (
          <Link
            to="/admin/publish"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2"
          >
            <span>Review {c.pending_drafts} pending draft{c.pending_drafts === 1 ? '' : 's'}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Authoritative Live vs Draft Metric Grid */}
      <section aria-label="Registry metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-slate-200 rounded-2xl p-5 bg-white">
          <p className="text-xs font-medium text-slate-500">Total Registered</p>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1">{c.total_registered}</p>
          <p className="text-xs text-slate-400 mt-1">All allocated UUIDs</p>
        </div>

        <div className="border border-slate-200 rounded-2xl p-5 bg-white">
          <p className="text-xs font-medium text-slate-500">Published Active</p>
          <p className="text-2xl font-bold font-mono text-emerald-700 mt-1">{c.published_active}</p>
          <p className="text-xs text-slate-400 mt-1">
            {c.published_inactive} inactive · {c.published_retired} retired
          </p>
        </div>

        <div className="border border-slate-200 rounded-2xl p-5 bg-white">
          <p className="text-xs font-medium text-slate-500">Pending Drafts</p>
          <p className="text-2xl font-bold font-mono text-amber-700 mt-1">{c.pending_drafts}</p>
          <p className="text-xs text-slate-400 mt-1">
            {c.deploying} deploying · {c.failed_deployments} failed
          </p>
        </div>

        <div className="border border-slate-200 rounded-2xl p-5 bg-white">
          <p className="text-xs font-medium text-slate-500">30-Day Profile Visits</p>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1">
            {data.analytics_30d.profile_visits}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {data.analytics_30d.qr_visits} QR visits · {data.analytics_30d.nfc_visits} NFC visits · {data.analytics_30d.total_interactions} actions
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 border border-slate-200 rounded-2xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Registrations & Edits</h2>
            <Link to="/admin/businesses" className="text-xs font-medium text-slate-600 hover:text-slate-900">
              View all
            </Link>
          </div>
          {data.recent_businesses.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No businesses registered yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_businesses.map((b) => (
                <div key={b.business_id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/businesses/${b.business_id}`}
                      className="text-sm font-medium text-slate-900 hover:underline truncate block"
                    >
                      {b.business_name}
                    </Link>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {b.category || 'Uncategorized'} · {b.status}
                      {b.has_pending_draft ? ` · Draft (${b.intended_action})` : ' · Synced'}
                    </p>
                  </div>
                  <Link
                    to={`/admin/businesses/${b.business_id}`}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                  >
                    Edit
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 border border-slate-200 rounded-2xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Publish Batches</h2>
            <Link to="/admin/publish" className="text-xs font-medium text-slate-600 hover:text-slate-900">
              Queue
            </Link>
          </div>
          {data.recent_publishes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No publish batches recorded yet. Edits stay on draft until published.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_publishes.map((p) => (
                <div key={p.commit_sha} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-800">{p.commit_sha.slice(0, 8)}</span>
                    <span className="font-medium text-emerald-700 capitalize">{p.state}</span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">{p.commit_message}</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {p.business_ids.length} profile(s) · {p.created_at.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
