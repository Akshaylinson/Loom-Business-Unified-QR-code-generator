import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, GitCommit, RefreshCw, XCircle } from 'lucide-react';
import type { AdminBusinessRecord, PublishBatchItemValidation, PublishRecord } from '@shared/types';
import { adminApi } from '@/services/api';
import { useAdmin } from './AdminContext';

export function AdminPublishQueuePage() {
  const { notify, requestReauth } = useAdmin();
  const [drafts, setDrafts] = useState<AdminBusinessRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [validation, setValidation] = useState<{
    items: PublishBatchItemValidation[];
    estimated_builds: number;
    can_publish: boolean;
    requires_reauth: boolean;
  } | null>(null);
  const [history, setHistory] = useState<PublishRecord[]>([]);
  const [commitMessage, setCommitMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listDrafts();
      setDrafts(res.items);
      setHistory(res.recent_publishes);
      setSelectedIds(new Set(res.items.map((d) => d.business_id)));
      setValidation(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load drafts');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setValidation(null);
  };

  const handleValidate = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      const res = await adminApi.validatePublish(ids);
      setValidation(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Validation failed');
    }
  };

  const handlePublish = async () => {
    const selectedDrafts = drafts.filter((d) => selectedIds.has(d.business_id));
    if (selectedDrafts.length === 0) return;

    let currentVal = validation;
    if (!currentVal) {
      currentVal = await adminApi.validatePublish(selectedDrafts.map((d) => d.business_id));
      setValidation(currentVal);
    }
    if (!currentVal.can_publish) {
      notify('error', 'Resolve validation errors before publishing.');
      return;
    }

    let reauthProof: string | undefined;
    if (currentVal.requires_reauth) {
      const proof = await requestReauth({
        action: 'publish_destructive',
        title: 'Confirm Sensitive Batch Publish',
        description:
          'This batch includes payment-enabled or retired profiles. Confirm your administrator password to commit to production.',
      });
      if (!proof) return;
      reauthProof = proof;
    }

    setPublishing(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const record = await adminApi.publishBatch({
        items: selectedDrafts.map((d) => ({
          business_id: d.business_id,
          expected_revision: d.metadata.draft_revision,
        })),
        idempotency_key: idempotencyKey,
        ...(commitMessage.trim() ? { commit_message: commitMessage.trim() } : {}),
        ...(reauthProof ? { reauth_proof: reauthProof } : {}),
      });
      notify('success', `Published ${record.business_ids.length} profile(s) in 1 atomic commit (${record.commit_sha.slice(0, 7)}).`);
      setCommitMessage('');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  const handleRefreshStatus = async (commitSha: string) => {
    try {
      const updated = await adminApi.getPublishStatus(commitSha);
      setHistory((prev) => prev.map((h) => (h.commit_sha === commitSha ? updated : h)));
      notify('info', `Deployment state: ${updated.state}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Status check failed');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Drafts & Batch Publishing</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Draft saves never trigger production builds. Selected drafts publish together in one atomic commit.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Pending Drafts */}
      <section className="border border-slate-200 rounded-2xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Pending Drafts ({drafts.length})
          </h2>
          {drafts.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleValidate}
                disabled={selectedIds.size === 0}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-xs font-medium text-slate-800"
              >
                Validate & Preview Diff
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={selectedIds.size === 0 || publishing}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <GitCommit className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{publishing ? 'Publishing...' : `Publish Selected (${selectedIds.size})`}</span>
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading pending drafts...</div>
        ) : drafts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No pending drafts. All businesses are synced with production.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {drafts.map((d) => {
              const checked = selectedIds.has(d.business_id);
              const valItem = validation?.items.find((v) => v.business_id === d.business_id);
              return (
                <div key={d.business_id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleId(d.business_id)}
                      />
                      <div>
                        <span className="text-sm font-semibold text-slate-900">
                          {d.draft?.business_name ?? d.business_id}
                        </span>
                        <p className="text-xs text-slate-500 font-mono">
                          {d.business_id} · action: {d.metadata.intended_action} · rev {d.metadata.draft_revision}
                        </p>
                      </div>
                    </label>
                    <div className="flex items-center gap-3 text-xs">
                      {d.validation_errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Ready
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> {d.validation_errors.length} issue(s)
                        </span>
                      )}
                      <Link
                        to={`/admin/businesses/${d.business_id}`}
                        className="text-slate-700 hover:underline font-medium"
                      >
                        Edit
                      </Link>
                    </div>
                  </div>

                  {valItem && (
                    <div className="ml-7 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
                      {valItem.diff_summary.map((line, i) => (
                        <p key={i} className="text-slate-700">• {line}</p>
                      ))}
                      {valItem.errors.map((err, i) => (
                        <p key={i} className="text-red-700 font-medium">Error: {err}</p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {drafts.length > 0 && (
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              aria-label="Optional publish commit message"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Optional commit note (e.g. Evening batch onboarding)..."
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
            />
            <span className="text-xs text-slate-500 whitespace-nowrap">
              Estimated production builds: <strong className="font-mono text-slate-800">{selectedIds.size > 0 ? 1 : 0}</strong>
            </span>
          </div>
        )}
      </section>

      {/* Publish History */}
      <section className="border border-slate-200 rounded-2xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">Deployment & Verification History</h2>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No publish commits recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map((h) => (
              <div key={h.commit_sha} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-medium text-slate-900">{h.commit_sha.slice(0, 10)}</span>
                    <span className="font-semibold text-emerald-700 capitalize">{h.state}</span>
                    <span className="text-slate-400">· {h.business_ids.length} business(es)</span>
                  </div>
                  <p className="text-slate-600">{h.commit_message}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-slate-400">{h.created_at.slice(0, 19).replace('T', ' ')}Z</span>
                  <button
                    type="button"
                    onClick={() => void handleRefreshStatus(h.commit_sha)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-700 font-medium"
                  >
                    Check State
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
