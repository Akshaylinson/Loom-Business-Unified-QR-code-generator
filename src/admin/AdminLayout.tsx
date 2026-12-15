import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  QrCode,
  Nfc,
  Settings,
  X,
} from 'lucide-react';
import { adminApi } from '@/services/api';
import { useAdmin } from './AdminContext';

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/businesses', label: 'Businesses', icon: Building2, end: true },
  { to: '/admin/businesses/new', label: 'Add Business', icon: PlusCircle, end: true },
  { to: '/admin/publish', label: 'Drafts & Publishing', icon: GitPullRequest, end: false },
  { to: '/admin/qr', label: 'QR Generator', icon: QrCode, end: false },
  { to: '/admin/nfc', label: 'NFC Studio', icon: Nfc, end: false },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { to: '/admin/settings', label: 'Settings', icon: Settings, end: false },
];

export function AdminLayout() {
  const { session, loadingSession, refreshSession, notify } = useAdmin();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');
    document.title = 'Admin Console — Loom';
  }, []);

  useEffect(() => {
    if (!loadingSession && !session?.authenticated) {
      navigate('/admin/login', { replace: true });
    }
  }, [loadingSession, session, navigate]);

  const handleLogout = async () => {
    try {
      await adminApi.logout();
      await refreshSession();
      notify('info', 'Signed out of Loom Admin.');
      navigate('/admin/login', { replace: true });
    } catch {
      notify('error', 'Failed to clear session cleanly.');
    }
  };

  if (loadingSession || !session?.authenticated) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4 bg-slate-50/70 border-r border-slate-200">
      <div className="space-y-6">
        <div className="px-2 pt-1 flex items-center justify-between">
          <Link to="/admin" className="text-base font-bold tracking-tight text-slate-900">
            Loom Admin
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Admin navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-900 border border-slate-200 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-200 space-y-2">
        <div className="px-3 py-1 text-xs text-slate-500 truncate">
          Signed in as <span className="font-medium text-slate-800">{session.username}</span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200 flex items-center gap-3 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 h-full bg-white z-10">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close drawer backdrop"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-slate-950/35"
          />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 bg-white sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center text-slate-700"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="text-xs font-medium text-slate-500">
              Codeless Technologies · Management Console
            </span>
          </div>
          <Link
            to="/admin/businesses/new"
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Business</span>
          </Link>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
