import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { adminApi, type SessionInfo } from '@/services/api';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface ReauthModalState {
  action: 'payment_approval' | 'publish_destructive' | 'retire_business';
  businessId?: string;
  title: string;
  description: string;
  resolve: (proof: string | null) => void;
}

interface AdminContextValue {
  session: SessionInfo | null;
  loadingSession: boolean;
  refreshSession: () => Promise<void>;
  notify: (kind: ToastMessage['kind'], text: string) => void;
  requestReauth: (opts: {
    action: 'payment_approval' | 'publish_destructive' | 'retire_business';
    businessId?: string;
    title: string;
    description: string;
  }) => Promise<string | null>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [reauthModal, setReauthModal] = useState<ReauthModalState | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthBusy, setReauthBusy] = useState(false);

  const refreshSession = useCallback(async () => {
    setLoadingSession(true);
    try {
      const s = await adminApi.getSession();
      setSession(s);
    } catch {
      setSession({ authenticated: false, needsSetup: false, username: null, expiresAt: null, csrfToken: null });
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const notify = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-1), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const requestReauth = useCallback(
    (opts: {
      action: 'payment_approval' | 'publish_destructive' | 'retire_business';
      businessId?: string;
      title: string;
      description: string;
    }) => {
      return new Promise<string | null>((resolve) => {
        setReauthPassword('');
        setReauthError(null);
        setReauthModal({ ...opts, resolve });
      });
    },
    [],
  );

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthModal) return;
    setReauthBusy(true);
    setReauthError(null);
    try {
      const res = await adminApi.reauth(reauthPassword, reauthModal.action, reauthModal.businessId);
      const resolver = reauthModal.resolve;
      setReauthModal(null);
      resolver(res.reauth_proof);
    } catch (err) {
      setReauthError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setReauthBusy(false);
    }
  };

  return (
    <AdminContext.Provider value={{ session, loadingSession, refreshSession, notify, requestReauth }}>
      {children}

      {/* Toast Container */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border px-4 py-3 text-xs font-medium shadow-sm flex items-center justify-between gap-3 ${
              t.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : t.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-500 hover:text-slate-900 px-1"
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* Action-bound Reauthentication Modal */}
      {reauthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reauth-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleReauthSubmit}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h2 id="reauth-modal-title" className="text-lg font-semibold text-slate-900">
                {reauthModal.title}
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{reauthModal.description}</p>
            </div>
            <div>
              <label htmlFor="reauth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Confirm administrator password
              </label>
              <input
                id="reauth-password"
                type="password"
                required
                autoFocus
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            {reauthError && (
              <p role="alert" className="text-xs text-red-600">
                {reauthError}
              </p>
            )}
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const resolver = reauthModal.resolve;
                  setReauthModal(null);
                  resolver(null);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reauthBusy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium"
              >
                {reauthBusy ? 'Verifying...' : 'Verify & Continue'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside AdminProvider');
  return ctx;
}
