import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { isTelemetryOptedOut, setTelemetryOptOut } from '@/services/telemetry';

export function PrivacyPage() {
  const [optedOut, setOptedOut] = useState(isTelemetryOptedOut());

  const toggleOptOut = () => {
    const next = !optedOut;
    setTelemetryOptOut(next);
    setOptedOut(next);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200/80">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Loom</span>
          </Link>
          <span className="text-xs text-slate-500">Privacy Notice</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12 space-y-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Privacy Notice</h1>
          <p className="text-sm text-slate-500">Loom — Developed by Codeless Technologies</p>
        </div>

        <section className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-semibold text-slate-900">1. Public Business Data</h2>
          <p>
            Public business pages under <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/b/&lt;uuid&gt;</code> display contact details, external links, and verified merchant UPI identifiers published with the business owner’s permission. These pages are marked <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">noindex</code> by default.
          </p>
        </section>

        <section className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-semibold text-slate-900">2. Privacy-Preserving Analytics</h2>
          <p>
            Loom counts visits and interactions by business and day in Asia/Kolkata. QR and NFC attribution comes from the link opened. Registered tag links also contribute a per-tag count and last visit time. Random event receipts briefly suppress duplicate submissions. We do not use third-party tracking cookies, do not persist IP addresses, do not fingerprint devices, and never record UPI payment amounts or customer identities.
          </p>
          <p>
            Loom respects Global Privacy Control (GPC) and Do Not Track (DNT) browser signals automatically. You can also toggle browser opt-out below:
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={toggleOptOut}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50 text-xs font-medium text-slate-900"
            >
              {optedOut ? 'Analytics opted out on this browser (Click to re-enable)' : 'Opt out of aggregate analytics on this browser'}
            </button>
          </div>
        </section>

        <section className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-semibold text-slate-900">3. Direct Merchant Payments</h2>
          <p>
            UPI payment buttons launch your device’s UPI application directly toward the business’s verified UPI ID. Loom does not process, hold, verify, or settle funds.
          </p>
        </section>

        <section className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-semibold text-slate-900">4. Corrections & Removal</h2>
          <p>
            Business owners or visitors can request corrections, deactivation, or permanent retirement of a profile via the{' '}
            <Link to="/report" className="text-slate-900 underline underline-offset-4">
              Abuse & Takedown Contact page
            </Link>. Note that prior CDN caches or Git repository history may retain historical revisions until purged via our documented administrative procedure.
          </p>
        </section>
      </main>
    </div>
  );
}
