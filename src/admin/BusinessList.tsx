import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, QrCode, Search } from 'lucide-react';
import { DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';
import type { BusinessListSummary } from '@shared/types';
import { buildCanonicalProfileUrl } from '@shared/utils';
import { adminApi } from '@/services/api';
import { useAdmin } from './AdminContext';

export function AdminBusinessListPage() {
  const { notify, requestReauth } = useAdmin();
  const [items, setItems] = useState<BusinessListSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('updated_desc');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const origin = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listBusinesses({ q, status, sort, page, pageSize: 20 });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to fetch businesses');
    } finally {
      setLoading(false);
    }
  }, [q, status, sort, page, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `${label} copied.`);
    } catch {
      notify('error', 'Clipboard copy failed.');
    }
  };

  const handleDeactivate = async (b: BusinessListSummary) => {
    try {
      await adminApi.deactivateBusiness(b.business_id);
      notify('success', `Staged deactivation draft for ${b.business_name}. Publish to apply live.`);
      void load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Deactivation failed');
    }
  };

  const handleRestore = async (b: BusinessListSummary) => {
    try {
      await adminApi.restoreBusiness(b.business_id);
      notify('success', `Staged restore draft for ${b.business_name}. Re-verify payment if needed.`);
      void load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Restore unavailable');
    }
  };

  const handleRetire = async (b: BusinessListSummary) => {
    const proof = await requestReauth({
      action: 'retire_business',
      businessId: b.business_id,
      title: `Retire ${b.business_name}`,
      description: 'Retiring reserves the UUID permanently and removes public data on next publish.',
    });
    if (!proof) return;
    try {
      await adminApi.retireBusiness(b.business_id, proof);
      notify('success', `Staged permanent retirement draft for ${b.business_name}.`);
      void load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Retirement failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Businesses</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {total} total profile{total === 1 ? '' : 's'} registered
          </p>
        </div>
        <Link
          to="/admin/businesses/new"
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center"
        >
          Add Business
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search businesses by name, category, or UUID"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, category, or UUID..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {([
              ['all', 'All'],
              ['active', 'Active'],
              ['inactive', 'Inactive'],
              ['retired', 'Retired'],
              ['pending_draft', 'Pending Drafts'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStatus(key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  status === key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort businesses"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
          >
            <option value="updated_desc">Recently updated</option>
            <option value="name_asc">Name (A-Z)</option>
            <option value="name_desc">Name (Z-A)</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="border border-slate-200 rounded-2xl bg-white overflow-x-auto">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading businesses...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">No businesses match your filters.</p>
            <Link
              to="/admin/businesses/new"
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium"
            >
              Create First Business
            </Link>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/50">
                <th className="py-3 px-4">Business</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Publish State</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((b) => {
                const canonicalUrl = buildCanonicalProfileUrl(origin, b.business_id);
                return (
                  <tr key={b.business_id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-4">
                      <Link
                        to={`/admin/businesses/${b.business_id}`}
                        className="font-medium text-slate-900 hover:underline block"
                      >
                        {b.business_name}
                      </Link>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                        <span>{b.category || 'Uncategorized'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{b.business_id.slice(0, 8)}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(b.business_id, 'UUID')}
                          aria-label={`Copy UUID for ${b.business_name}`}
                          className="text-slate-400 hover:text-slate-800"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs capitalize text-slate-700">{b.status}</td>
                    <td className="py-3.5 px-4 text-xs">
                      {b.has_pending_draft ? (
                        <span className="text-amber-700 font-medium">
                          Draft ({b.intended_action}, rev {b.draft_revision})
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium capitalize">{b.deployment_state}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {b.payment_enabled ? (b.payment_verified ? 'Verified UPI' : 'Needs approval') : 'Off'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2 text-xs font-medium">
                        <Link
                          to={`/admin/businesses/${b.business_id}`}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-800"
                        >
                          Edit
                        </Link>
                        <Link
                          to={`/admin/qr/${b.business_id}`}
                          aria-label={`Generate QR for ${b.business_name}`}
                          className="p-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-700"
                        >
                          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleCopy(canonicalUrl, 'Canonical URL')}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-700"
                        >
                          Copy URL
                        </button>
                        <Link
                          to={`/b/${b.business_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open live page for ${b.business_name}`}
                          className="p-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-700"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                        {b.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(b)}
                            className="px-2 py-1.5 text-amber-700 hover:underline"
                          >
                            Deactivate
                          </button>
                        ) : b.status === 'inactive' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRestore(b)}
                              className="px-2 py-1.5 text-emerald-700 hover:underline"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRetire(b)}
                              className="px-2 py-1.5 text-red-700 hover:underline"
                            >
                              Retire
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {total > 20 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Page {page}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
