import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { adminApi } from '@/services/api';
import { useAdmin } from './AdminContext';

export function AdminLoginPage() {
  const { session, loadingSession, refreshSession, notify } = useAdmin();
  const navigate = useNavigate();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loadingSession && session?.authenticated) {
      navigate('/admin', { replace: true });
    }
  }, [loadingSession, session, navigate]);

  const needsSetup = Boolean(session?.needsSetup);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      if (needsSetup) {
        await adminApi.bootstrapAdmin(username.trim(), password);
        notify('success', 'Administrator credentials initialized.');
      } else {
        await adminApi.login(username.trim(), password);
      }
      await refreshSession();
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col justify-between px-6 py-10">
      <div className="max-w-md w-full mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Loom</span>
        </Link>
      </div>

      <main className="max-w-md w-full mx-auto my-auto">
        <div className="border border-slate-200 rounded-2xl p-8 space-y-6 bg-white">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {needsSetup ? 'Initialize Local Admin' : 'Admin Sign In'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {needsSetup
                ? 'No ADMIN_PASSWORD_HASH secret is configured yet. Create a local administrator password (min 10 chars) for preview, or set ADMIN_PASSWORD_HASH in your environment.'
                : 'Private Codeless Technologies administration console.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={needsSetup ? 10 : 8}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="admin-password-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >
              {busy ? 'Signing in...' : needsSetup ? 'Create Admin & Sign In' : 'Sign In'}
            </button>
          </form>
        </div>
      </main>

      <div className="max-w-md w-full mx-auto text-center text-xs text-slate-400">
        Loom — Codeless Technologies
      </div>
    </div>
  );
}
