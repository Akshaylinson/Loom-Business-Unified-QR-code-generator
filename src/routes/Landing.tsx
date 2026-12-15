import { Link } from 'react-router-dom';
import { ArrowRight, Check, QrCode, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { PRODUCT_NAME, PRODUCT_TAGLINE } from '@shared/constants';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-zone Top Bar */}
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {PRODUCT_NAME}
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <Link to="/b/550e8400-e29b-41d4-a716-446655440000" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Sample profile
            </Link>
            <Link to="/privacy" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Privacy
            </Link>
            <Link to="/admin" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Admin
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/qr"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open QR Studio</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
                Codeless Technologies · Digital Business Identity
              </p>
              <h1 className="text-[clamp(2.25rem,4.4vw,3.75rem)] font-bold tracking-tight text-slate-950 leading-[1.08]">
                {PRODUCT_TAGLINE}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Loom gives every storefront, studio, and local business one permanent QR destination for social links, menus, contact cards, and direct merchant UPI—hosted free with zero transaction commissions.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/b/550e8400-e29b-41d4-a716-446655440000"
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>View live sample profile</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/qr"
                  className="min-h-[48px] px-6 py-3 rounded-xl border border-slate-200 hover:border-slate-300 bg-white text-slate-900 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  <span>Generate free QR</span>
                </Link>
              </div>

              <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Immutable permanent URL</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Zero subscription fees</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Direct merchant UPI</span>
                </div>
              </div>
            </div>

            {/* Clean Typographic Mobile Profile Preview Mockup */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-slate-200 bg-slate-50/70 p-6 sm:p-8">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="rounded-2xl bg-[#0f0f0f] text-white p-5 space-y-2">
                    <p className="text-[11px] font-medium opacity-80">Furniture & Homeware</p>
                    <h2 className="text-lg font-bold tracking-tight">Malabar Timber & Craft</h2>
                    <p className="text-xs opacity-85 leading-relaxed">
                      Handcrafted teak and rosewood furniture for modern homes.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="h-10 rounded-xl border border-slate-200 flex items-center justify-center text-xs font-medium text-slate-700">
                      Call
                    </div>
                    <div className="h-10 rounded-xl border border-slate-200 flex items-center justify-center text-xs font-medium text-slate-700">
                      WhatsApp
                    </div>
                    <div className="h-10 rounded-xl border border-slate-200 flex items-center justify-center text-xs font-medium text-slate-700">
                      Save vCard
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-11 rounded-xl border border-slate-200 px-3.5 flex items-center justify-between text-xs font-medium text-slate-800">
                      <span>2026 Woodcraft Catalogue</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    </div>
                    <div className="h-11 rounded-xl border border-slate-200 px-3.5 flex items-center justify-between text-xs font-medium text-slate-800">
                      <span>Review us on Google</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 text-center mt-3 font-mono">
                  loom.codelessai.in/b/550e8400-…
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-slate-200/80 bg-slate-50/50 py-20">
          <div className="max-w-6xl mx-auto px-6 space-y-12">
            <div className="max-w-2xl space-y-3">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Built once, printed forever
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Every business receives a dedicated immutable identifier managed by Codeless Technologies. Update links, menus, opening hours, or themes anytime without reprinting counter signs.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <span className="text-xs font-mono font-medium text-slate-500">01</span>
                <h3 className="text-lg font-semibold text-slate-900">Static Edge Delivery</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Customer QR scans fetch only a lightweight static JSON profile from the CDN—loading reliably on mobile networks with no login walls or ad banners.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <span className="text-xs font-mono font-medium text-slate-500">02</span>
                <h3 className="text-lg font-semibold text-slate-900">Verified Direct UPI</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Payments go straight from customer UPI apps to the merchant’s verified UPI ID or uploaded merchant QR. Loom never holds or routes funds.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <span className="text-xs font-mono font-medium text-slate-500">03</span>
                <h3 className="text-lg font-semibold text-slate-900">Browser-Only QR Studio</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Generate crisp PNG and SVG QR codes locally in your browser with WCAG contrast warnings, center logos, and print-ready counter sheets.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Onboarding CTA */}
        <section className="py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="space-y-3 max-w-xl">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Onboard your business with Codeless Technologies
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Business profiles are curated and verified by our team to keep customer pages fast, accurate, and ad-free. Your digital profile and permanent QR are free. Loom Tap stickers, cards, and counter stands are optional physical accessories.
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4" aria-hidden="true" /> Mobile-first 320px+ layout
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" /> Privacy-preserving metrics
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" aria-hidden="true" /> Malayalam & English typography
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 shrink-0">
                <Link
                  to="/qr"
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Try QR Studio</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/admin"
                  className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 text-slate-800 text-sm font-medium inline-flex items-center transition-colors whitespace-nowrap"
                >
                  Admin Console
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-8">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>Loom — Developed by Codeless Technologies</p>
          <div className="flex items-center gap-5">
            <Link to="/qr" className="hover:text-slate-900">QR Studio</Link>
            <Link to="/privacy" className="hover:text-slate-900">Privacy</Link>
            <Link to="/report" className="hover:text-slate-900">Report concern</Link>
            <Link to="/admin" className="hover:text-slate-900">Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
