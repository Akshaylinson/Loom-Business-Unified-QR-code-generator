import { useState, type CSSProperties } from 'react';
import { Check, Copy, ExternalLink, QrCode, Smartphone, Wallet, X } from 'lucide-react';
import { PAYMENT_DISCLAIMER } from '@shared/constants';
import type { PaymentConfig, ThemeConfig } from '@shared/types';
import { buildUpiIntentUri, getRelativeLuminance, isSafeHttpsUrl, isValidUpiVpa, validateUpiAmount } from '@shared/utils';
import type { AnalyticsEventType } from '@shared/constants';
import { getFontFamilyCss } from '@/utils/fonts';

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

  const cardBg = theme.background_color;
  const cardFg = theme.font_color;
  const accentBg = darkBackground ? theme.background_color : theme.font_color;
  const accentFg = darkBackground ? theme.font_color : theme.background_color;
  const subText = darkBackground
    ? `color-mix(in srgb, ${cardFg} 55%, ${cardBg})`
    : `color-mix(in srgb, ${cardFg} 55%, ${cardBg})`;
  const borderColor = darkBackground
    ? `color-mix(in srgb, ${cardFg} 15%, ${cardBg})`
    : `color-mix(in srgb, ${cardFg} 15%, ${cardBg})`;

  return (
    <section aria-label="Direct merchant payment" style={{ ...cardStyle, backgroundColor: cardBg, borderColor }} className="rounded-[22px] border shadow-sm">
      <div className="flex items-center gap-3 rounded-t-[21px] border-b px-4 py-3 sm:px-5"
        style={{ backgroundColor: `color-mix(in srgb, ${accentBg} 10%, ${cardBg})`, borderColor }}>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: accentBg, color: accentFg }}>
          <Wallet className="size-5" aria-hidden="true" />
        </span>
        <h2 style={{ fontFamily: getFontFamilyCss(theme.font_family), color: cardFg }} className="text-base font-bold">Direct Payment</h2>
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        <div className="min-w-0">
          <p className="text-xs font-medium" style={{ color: subText }}>Verified merchant payee</p>
          <p className="text-base font-semibold mt-0.5 break-words" style={{ color: cardFg }}>
            {payment.payee_name}
          </p>
          {payment.upi_id && (
            <span className="inline-flex items-center gap-1.5 mt-1">
              <span className="text-sm font-mono break-all" style={{ color: subText }}>{payment.upi_id}</span>
              <button
                type="button"
                onClick={handleCopyUpi}
                aria-label={copiedUpi ? 'Copied' : 'Copy UPI ID'}
                className="shrink-0 rounded-md p-0.5 transition-colors hover:opacity-70"
                style={{ color: subText }}
              >
                {copiedUpi
                  ? <Check className="w-[1em] h-[1em] text-emerald-500" style={{ fontSize: '0.875rem' }} aria-hidden="true" />
                  : <Copy className="w-[1em] h-[1em]" style={{ fontSize: '0.875rem' }} aria-hidden="true" />}
              </button>
            </span>
          )}
        </div>

        {hasValidUpi && (
          <div className="space-y-3">
            <div>
              <label htmlFor="loom-upi-amount" className="block text-xs font-medium mb-1.5" style={{ color: subText }}>
                Amount in INR (optional)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium" style={{ color: subText }}>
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
                  style={{ backgroundColor: `color-mix(in srgb, ${cardFg} 5%, ${cardBg})`, color: cardFg, borderColor }}
                  className="w-full min-h-[44px] pl-8 pr-4 py-2 rounded-xl border text-sm font-mono placeholder:opacity-40 focus:outline-none"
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
                style={{ backgroundColor: accentBg, color: accentFg }}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl hover:brightness-110 text-sm font-semibold inline-flex items-center justify-center gap-2"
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
                  style={{ borderColor, color: cardFg, backgroundColor: `color-mix(in srgb, ${cardFg} 5%, ${cardBg})` }}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>Merchant QR</span>
                </button>
              )}
            </div>

            {desktopHint && (
            <div className="rounded-xl p-3 text-xs leading-relaxed" style={{ backgroundColor: `color-mix(in srgb, ${cardFg} 6%, ${cardBg})`, color: subText }}>
                UPI apps open directly on mobile phones. On desktop, scan the Merchant QR (if shown) or copy the UPI ID <span className="font-mono font-medium" style={{ color: cardFg }}>{payment.upi_id}</span> into your UPI app.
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
            style={{ backgroundColor: accentBg, color: accentFg }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl hover:brightness-110 text-sm font-semibold inline-flex items-center justify-center gap-2"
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

        {/* UPI app icons */}
        <div className="flex items-center gap-2 flex-wrap border-t pt-3" style={{ borderColor }}>
          <span className="text-xs" style={{ color: subText }}>Supported by</span>
          {[
            { name: 'GPay', src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f2/Google_Pay_Logo.svg/120px-Google_Pay_Logo.svg.png' },
            { name: 'PhonePe', src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5f/PhonePe_Logo.svg/120px-PhonePe_Logo.svg.png' },
            { name: 'Paytm', src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/24/Paytm_Logo_%28standalone%29.svg/120px-Paytm_Logo_%28standalone%29.svg.png' },
            { name: 'BHIM', src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e1/UPI-Logo-vector.svg/120px-UPI-Logo-vector.svg.png' },
          ].map((app) => (
            <img key={app.name} src={app.src} alt={app.name} className="h-5 w-auto object-contain opacity-80" />
          ))}
        </div>

        <p className="text-xs leading-relaxed" style={{ color: subText }}>
          {PAYMENT_DISCLAIMER}
        </p>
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
                src={payment.qr_image_url}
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
