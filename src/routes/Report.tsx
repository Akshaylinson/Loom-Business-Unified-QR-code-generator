import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';

export function ReportPage() {
  const contactEmail = 'abuse@codelessai.in';

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200/80">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Loom</span>
          </Link>
          <span className="text-xs text-slate-500">Report & Takedown</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Report a Profile or Payment Concern</h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          If you suspect an unauthorized business listing, misleading link, or incorrect merchant payment destination on Loom, please contact Codeless Technologies immediately with the profile URL or UUID.
        </p>

        <div className="border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Abuse & Verification Contact</h2>
          <p className="text-sm text-slate-600">
            Include the exact <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/b/&lt;uuid&gt;</code> URL and a brief description of the issue. Verified takedown requests are deactivated promptly in the next administrative publish.
          </p>
          <a
            href={`mailto:${contactEmail}?subject=${encodeURIComponent('Loom Profile Takedown / Abuse Report')}`}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
            <span>Email {contactEmail}</span>
          </a>
        </div>
      </main>
    </div>
  );
}
