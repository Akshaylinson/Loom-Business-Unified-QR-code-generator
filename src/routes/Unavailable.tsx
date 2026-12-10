import { Link } from 'react-router-dom';
import { Footer } from '@/components/Footer';

export function Unavailable({
  status,
  businessName,
}: {
  status: 'inactive' | 'retired';
  businessName?: string;
}) {
  return (
    <main className="min-h-screen bg-white text-slate-900 flex flex-col justify-between px-6 py-16">
      <div className="max-w-md w-full mx-auto my-auto border border-slate-200 rounded-2xl p-8 text-center space-y-4">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
          {status === 'retired' ? 'Profile Retired' : 'Temporarily Unavailable'}
        </p>
        <h1 className="text-2xl font-bold text-slate-900">
          {businessName ? businessName : 'This business page is unavailable'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {status === 'retired'
            ? 'This business profile has been permanently retired and is no longer accepting connections or payments.'
            : 'This business profile is currently paused. Contact the business directly or check back later.'}
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 text-sm font-medium text-slate-800 transition-colors"
          >
            About Loom
          </Link>
        </div>
      </div>
      <div className="max-w-md w-full mx-auto">
        <Footer minimal />
      </div>
    </main>
  );
}
