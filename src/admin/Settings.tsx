import { useEffect, useState } from 'react';
import { adminApi, type AdminSettingsInfo } from '@/services/api';

export function AdminSettingsPage() {
  const [info, setInfo] = useState<AdminSettingsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi
      .getSettings()
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings'));
  }, []);

  if (error) {
    return <div className="border border-red-200 bg-red-50 rounded-2xl p-6 text-sm text-red-800">{error}</div>;
  }

  if (!info) {
    return <div className="text-sm text-slate-500">Loading settings...</div>;
  }

  const buildPct = Math.min(
    100,
    Math.round((info.quotas.monthly_builds_estimated / info.quotas.monthly_build_limit) * 100),
  );

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings & Quotas</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Non-secret runtime configuration and zero-cost free-tier headroom estimates.
        </p>
      </div>

      <section className="border border-slate-200 rounded-2xl bg-white p-6 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Environment & Repository</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
          <div>
            <dt className="text-slate-500">Canonical Public Origin</dt>
            <dd className="font-mono text-slate-900 mt-0.5">{info.public_origin}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Storage Mode</dt>
            <dd className="font-mono text-slate-900 mt-0.5">
              {info.storage_mode === 'github' ? 'GitHub Git Data API' : 'Local Filesystem + SQLite D1'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Production Branch</dt>
            <dd className="font-mono text-slate-900 mt-0.5">{info.production_branch}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Draft Branch</dt>
            <dd className="font-mono text-slate-900 mt-0.5">{info.draft_branch} (previews disabled)</dd>
          </div>
          <div>
            <dt className="text-slate-500">Analytics Ingestion</dt>
            <dd className="font-medium text-slate-900 mt-0.5">
              {info.analytics_enabled ? 'Enabled (Asia/Kolkata)' : 'Disabled globally'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Cloudflare Pages API</dt>
            <dd className="font-medium text-slate-900 mt-0.5">
              {info.cloudflare_pages_configured ? 'Configured' : 'Local / Read-only token unset'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Free-Tier Quota Estimates (Local Tracking)</h2>
        <div className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">Monthly Pages Builds (Estimated)</span>
            <span className="font-mono text-slate-900">
              {info.quotas.monthly_builds_estimated} / {info.quotas.monthly_build_limit} ({buildPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                info.quotas.build_warning_level === 'critical'
                  ? 'bg-red-600'
                  : info.quotas.build_warning_level === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-slate-900'
              }`}
              style={{ width: `${buildPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
          <div>
            <p className="text-slate-500">D1 Writes Today (Estimated)</p>
            <p className="font-mono text-slate-900 mt-0.5">
              {info.quotas.d1_writes_today_estimated} / {info.quotas.d1_daily_write_limit.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Worker Daily Request Allowance</p>
            <p className="font-mono text-slate-900 mt-0.5">
              {info.quotas.worker_requests_limit_daily.toLocaleString()} req/day
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
