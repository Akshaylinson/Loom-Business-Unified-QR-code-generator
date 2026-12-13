import { useState, type CSSProperties } from 'react';
import { Check, Copy, ExternalLink, QrCode, Smartphone, Wallet, X } from 'lucide-react';
import { PAYMENT_DISCLAIMER, DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';
import type { PaymentConfig, ThemeConfig } from '@shared/types';
import { buildUpiIntentUri, getRelativeLuminance, isSafeHttpsUrl, isValidUpiVpa, validateUpiAmount } from '@shared/utils';
import type { AnalyticsEventType } from '@shared/constants';
import { getFontFamilyCss } from '@/utils/fonts';

const PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;
function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/assets/')) return `${PUBLIC_ORIGIN}${url}`;
  return url;
}

interface PaymentCardProps {
  payment: PaymentConfig;
  businessName: string;
  theme: ThemeConfig;
  previewMode?: boolean;
  onTrack?: (eventType: AnalyticsEventType) => void;
}

export function PaymentCard({ payment, businessName, theme, previewMode = false, onTrack }: PaymentCardProps) {
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [desktopHint, setDesktopHint] = useState(false);

  if (!payment.enabled || !payment.payee_name) {
    return null;
  }

  const hasValidUpi = Boolean(payment.upi_id && isValidUpiVpa(payment.upi_id));
  const hasValidPaymentUrl = Boolean(payment.payment_url && isSafeHttpsUrl(payment.payment_url));
  const hasQrImage = Boolean(payment.qr_image_url);

  if (!hasValidUpi && !hasValidPaymentUrl && !hasQrImage) {
    return null;
  }

  const darkBackground = getRelativeLuminance(theme.background_color) < getRelativeLuminance(theme.font_color);
  const cardStyle = {
    '--pay-accent': darkBackground ? theme.background_color : theme.font_color,
    '--pay-on-accent': darkBackground ? theme.font_color : theme.background_color,
  } as CSSProperties;

  const handleAmountChange = (val: string) => {
    setAmount(val);
    const check = validateUpiAmount(val);
    setAmountError(check.valid ? null : (check.error ?? 'Invalid amount'));
  };

  const handleCopyUpi = async () => {
    if (!payment.upi_id) return;
    onTrack?.('upi_copy');
    try {
      await navigator.clipboard.writeText(payment.upi_id);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenUpiApp = () => {
    if (!payment.upi_id) return;
    const check = validateUpiAmount(amount);
    if (!check.valid) {
      setAmountError(check.error ?? 'Enter a valid amount');
      return;
    }

    onTrack?.('upi_intent');
    if (previewMode) {
      setDesktopHint(true);
      return;
    }

    const isMobile =
      typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (!isMobile) {
      setDesktopHint(true);
      return;
    }

    const uri = buildUpiIntentUri({
      upiId: payment.upi_id,
      payeeName: payment.payee_name ?? businessName,
      amount: check.formatted,
      note: `Payment to ${businessName}`,
    });

    if (uri) {
      window.location.href = uri;
    }
  };

  return (
    <section aria-label="Direct merchant payment" style={cardStyle} className="rounded-[22px] bg-white border border-slate-200 shadow-sm">
      <div className="flex items-center gap-3 rounded-t-[21px] border-b border-slate-200 px-4 py-3 sm:px-5" style={{ background: 'var(--pay-accent)' }}>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10" style={{ background: 'color-mix(in srgb, var(--pay-on-accent) 15%, transparent)', color: 'var(--pay-on-accent)' }}>
          <Wallet className="size-5" aria-hidden="true" />
        </span>
        <h2 style={{ fontFamily: getFontFamilyCss(theme.font_family), color: 'var(--pay-on-accent)' }} className="text-base font-bold">Direct Payment</h2>
        <span className="ml-auto text-[10px] font-bold tracking-widest rounded-full px-2 py-0.5" style={{ color: 'var(--pay-on-accent)', background: 'color-mix(in srgb, var(--pay-on-accent) 15%, transparent)', border: '1px solid color-mix(in srgb, var(--pay-on-accent) 25%, transparent)' }}>UPI</span>
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">Verified merchant payee</p>
          <p className="text-base font-semibold text-slate-900 mt-0.5 break-words">{payment.payee_name}</p>
          {payment.upi_id && (
            <span className="inline-flex items-center gap-1.5 mt-1">
              <span className="text-sm font-mono text-slate-600 break-all">{payment.upi_id}</span>
              <button
                type="button"
                onClick={handleCopyUpi}
                aria-label={copiedUpi ? 'Copied' : 'Copy UPI ID'}
                className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700 transition-colors"
              >
                {copiedUpi
                  ? <Check className="w-[0.875rem] h-[0.875rem] text-emerald-500" aria-hidden="true" />
                  : <Copy className="w-[0.875rem] h-[0.875rem]" aria-hidden="true" />}
              </button>
            </span>
          )}
        </div>

        {hasValidUpi && (
          <div className="space-y-3">
            <div>
              <label htmlFor="loom-upi-amount" className="block text-xs font-medium text-slate-600 mb-1.5">
                Amount in INR (optional)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-500">
                  ₹
                </span>
                <input
                  id="loom-upi-amount"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="0.00"
                  aria-invalid={amountError ? 'true' : 'false'}
                  className="w-full min-h-[44px] pl-8 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>
              {amountError && (
                <p role="alert" className="mt-1.5 text-xs text-red-600">
                  {amountError}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleOpenUpiApp}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{ background: 'var(--pay-accent)', color: 'var(--pay-on-accent)' }}
              >
                <Smartphone className="w-4 h-4" aria-hidden="true" />
                <span>Pay with UPI</span>
              </button>

              {hasQrImage && (
                <button
                  type="button"
                  onClick={() => {
                    onTrack?.('merchant_qr_reveal');
                    setShowQrModal(true);
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-white text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>Merchant QR</span>
                </button>
              )}
            </div>

            {desktopHint && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
                UPI apps open directly on mobile phones. On desktop, scan the Merchant QR (if shown) or copy the UPI ID <span className="font-mono font-medium">{payment.upi_id}</span> into your UPI app.
              </div>
            )}
          </div>
        )}

        {!hasValidUpi && hasQrImage && (
          <button
            type="button"
            onClick={() => {
              onTrack?.('merchant_qr_reveal');
              setShowQrModal(true);
            }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
            style={{ background: 'var(--pay-accent)', color: 'var(--pay-on-accent)' }}
          >
            <QrCode className="w-4 h-4" aria-hidden="true" />
            <span>Show Merchant QR</span>
          </button>
        )}

        {hasValidPaymentUrl && payment.payment_url && (
          <a
            href={payment.payment_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onTrack?.('payment_link_click')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-white text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>Open Merchant Payment Link</span>
            <ExternalLink className="w-4 h-4 text-slate-500" aria-hidden="true" />
          </a>
        )}

        {/* UPI app badges */}
        <div className="flex items-center gap-2 flex-wrap border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-400">Pay via</span>
          {[
            { name: 'GPay', color: '#1a73e8' },
            { name: 'PhonePe', color: '#5f259f' },
            { name: 'Paytm', color: '#002970' },
            { name: 'BHIM', color: '#00529b' },
            { name: 'Amazon Pay', color: '#ff9900' },
          ].map((app) => (
            <span
              key={app.name}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
              style={{ color: app.color, borderColor: `${app.color}40`, backgroundColor: `${app.color}10` }}
            >
              {app.name}
            </span>
          ))}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">{PAYMENT_DISCLAIMER}</p>
      </div>

      {showQrModal && payment.qr_image_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Merchant UPI QR code"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Scan Merchant UPI QR</h3>
                <p className="text-xs text-slate-500 mt-0.5">{payment.payee_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                aria-label="Close merchant QR dialog"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-center">
              <img
                src={resolveAssetUrl(payment.qr_image_url) ?? ''}
                alt={`Merchant UPI QR for ${payment.payee_name}`}
                referrerPolicy="no-referrer"
                className="w-60 h-60 object-contain"
              />
            </div>
            {payment.upi_id && (
              <p className="text-center text-xs font-mono text-slate-600 break-all">{payment.upi_id}</p>
            )}
            <p className="text-xs text-slate-500 text-center">{PAYMENT_DISCLAIMER}</p>
          </div>
        </div>
      )}
    </section>
  );
}
