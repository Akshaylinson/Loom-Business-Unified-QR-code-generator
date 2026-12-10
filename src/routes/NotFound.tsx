import { Link } from 'react-router-dom';
import { Footer } from '@/components/Footer';

export function NotFound({ reason }: { reason?: 'invalid_uuid' | 'not_found' | 'invalid_data' }) {
  const title =
    reason === 'invalid_uuid'
      ? 'Invalid business link'
      : reason === 'invalid_data'
      ? 'Profile data unavailable'
      : 'Business profile not found';

  const message =
    reason === 'invalid_uuid'
      ? 'This Loom link does not match a valid profile identifier. Check the QR code or URL and try again.'
      : reason === 'invalid_data'
      ? 'This profile could not be verified. Please contact Codeless Technologies if the issue persists.'
      : 'No active Loom profile exists at this address yet, or the link may have been mistyped.';

  return (
    <main className="min-h-screen bg-white text-slate-900 flex flex-col justify-between px-6 py-16">
      <div className="max-w-md w-full mx-auto my-auto border border-slate-200 rounded-2xl p-8 text-center space-y-4">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">404</p>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            Go to Loom home
          </Link>
          <Link
            to="/qr"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 text-sm font-medium text-slate-800 transition-colors"
          >
            QR Studio
          </Link>
        </div>
      </div>
      <div className="max-w-md w-full mx-auto">
        <Footer minimal />
      </div>
    </main>
  );
}
