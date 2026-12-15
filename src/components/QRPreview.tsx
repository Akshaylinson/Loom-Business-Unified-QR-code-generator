import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Printer } from 'lucide-react';
import {
  evaluateQrContrast,
  generateQrPngDataUrl,
  generateQrSvg,
  triggerDownload,
  type QrErrorCorrection,
} from '@/utils/qr';

interface QRPreviewProps {
  payload: string;
  combinedAccessory?: boolean;
  businessName?: string;
  businessId?: string;
  paymentEnabled?: boolean;
  canonicalDisplayUrl?: string;
  isUnpublishedDraft?: boolean;
  isNonProductionOrigin?: boolean;
  unverifiedUtilityWarning?: boolean;
}

type PrintFormat = 'counter_a5' | 'visiting_card' | 'shop_sticker';

export function QRPreview({
  payload,
  combinedAccessory = false,
  businessName,
  businessId,
  paymentEnabled = false,
  canonicalDisplayUrl,
  isUnpublishedDraft = false,
  isNonProductionOrigin = false,
  unverifiedUtilityWarning = false,
}: QRPreviewProps) {
  const [sizePx, setSizePx] = useState<512 | 1024 | 2048>(1024);
  const [foreground, setForeground] = useState('#0F172A');
  const [background, setBackground] = useState('#FFFFFF');
  const [errorCorrection, setErrorCorrection] = useState<QrErrorCorrection>('M');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [previewPng, setPreviewPng] = useState<string | null>(null);
  const [scanVerified, setScanVerified] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('counter_a5');
  const [showPrintSheet, setShowPrintSheet] = useState(false);

  const contrast = evaluateQrContrast(foreground, background);

  useEffect(() => {
    let active = true;
    if (!payload) {
      setPreviewPng(null);
      setScanVerified(false);
      return;
    }
    setRenderError(null);
    generateQrPngDataUrl({
      payload,
      sizePx: 512,
      foreground,
      background,
      errorCorrection: logoDataUrl ? 'H' : errorCorrection,
      marginModules: 4,
      logoDataUrl,
    })
      .then((res) => {
        if (!active) return;
        setPreviewPng(res.dataUrl);
        setScanVerified(res.verifiedDecode);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRenderError(err instanceof Error ? err.message : 'Unable to encode QR payload.');
        setPreviewPng(null);
        setScanVerified(false);
      });
    return () => {
      active = false;
    };
  }, [payload, foreground, background, errorCorrection, logoDataUrl]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setRenderError('Center logo must be PNG, JPEG, or WebP.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setRenderError('Center logo must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setErrorCorrection('H');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPng = async () => {
    if (!payload) return;
    const res = await generateQrPngDataUrl({
      payload,
      sizePx,
      foreground,
      background,
      errorCorrection: logoDataUrl ? 'H' : errorCorrection,
      marginModules: 4,
      logoDataUrl,
    });
    const slug = (businessName ?? 'loom-qr').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerDownload(res.dataUrl, `${slug}-${sizePx}px.png`);
  };

  const handleDownloadSvg = async () => {
    if (!payload) return;
    const svg = await generateQrSvg({
      payload,
      sizePx,
      foreground,
      background,
      errorCorrection: logoDataUrl ? 'H' : errorCorrection,
      marginModules: 4,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const slug = (businessName ?? 'loom-qr').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerDownload(blob, `${slug}.svg`);
  };

  const printCaption = combinedAccessory && scanVerified ? 'TAP OR SCAN' : paymentEnabled ? 'Scan to connect & pay' : 'Scan to connect';

  return (
    <div className="space-y-6">
      {isNonProductionOrigin && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>
            Non-production origin detected. Verify your canonical production domain before printing physical QR codes.
          </span>
        </div>
      )}

      {isUnpublishedDraft && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>
            Unpublished draft preview: publish this business first before delivering printed QRs to the merchant.
          </span>
        </div>
      )}

      {unverifiedUtilityWarning && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>
            Unverified utility UPI QR: verify the recipient name and VPA in your UPI app before accepting payments.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center space-y-4">
          <div className="w-full aspect-square max-w-[280px] rounded-xl border border-slate-100 bg-slate-50 flex items-center justify-center p-4">
            {previewPng ? (
              <img
                src={previewPng}
                alt="Generated QR code preview"
                className="w-full h-full object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
            ) : (
              <p className="text-xs text-slate-400 text-center">Enter valid input to generate QR</p>
            )}
          </div>

          {payload && (
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Local scan check</span>
                {scanVerified ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Decoded exact payload
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    Verify contrast / logo size
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] font-medium text-slate-500 mb-1">Encoded payload</p>
                <p className="text-xs font-mono text-slate-800 break-all">{payload}</p>
              </div>
            </div>
          )}

          {contrast.warning && (
            <div className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              {contrast.warning}
            </div>
          )}

          {renderError && (
            <div className="w-full rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {renderError}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="qr-fg-hex" className="block text-xs font-medium text-slate-700 mb-1.5">
                Foreground color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick QR foreground color"
                  value={foreground}
                  onChange={(e) => setForeground(e.target.value.toUpperCase())}
                  className="w-11 h-11 shrink-0 rounded-lg border border-slate-200 p-1 cursor-pointer bg-white"
                />
                <input
                  id="qr-fg-hex"
                  type="text"
                  value={foreground}
                  onChange={(e) => setForeground(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qr-bg-hex" className="block text-xs font-medium text-slate-700 mb-1.5">
                Background color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick QR background color"
                  value={background}
                  onChange={(e) => setBackground(e.target.value.toUpperCase())}
                  className="w-11 h-11 shrink-0 rounded-lg border border-slate-200 p-1 cursor-pointer bg-white"
                />
                <input
                  id="qr-bg-hex"
                  type="text"
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qr-ec-level" className="block text-xs font-medium text-slate-700 mb-1.5">
                Error correction
              </label>
              <select
                id="qr-ec-level"
                value={logoDataUrl ? 'H' : errorCorrection}
                disabled={Boolean(logoDataUrl)}
                onChange={(e) => setErrorCorrection(e.target.value as QrErrorCorrection)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50"
              >
                <option value="M">M (15% recovery)</option>
                <option value="Q">Q (25% recovery)</option>
                <option value="H">H (30% recovery — required for logo)</option>
              </select>
            </div>

            <div>
              <label htmlFor="qr-size-px" className="block text-xs font-medium text-slate-700 mb-1.5">
                PNG export resolution
              </label>
              <select
                id="qr-size-px"
                value={sizePx}
                onChange={(e) => setSizePx(Number(e.target.value) as 512 | 1024 | 2048)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value={512}>512 x 512 px</option>
                <option value={1024}>1024 x 1024 px (Default)</option>
                <option value={2048}>2048 x 2048 px (Print)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <label htmlFor="qr-logo-upload" className="block text-xs font-medium text-slate-700 mb-1">
                Optional center logo (auto-enables H correction, PNG export)
              </label>
              <input
                id="qr-logo-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
              />
            </div>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => setLogoDataUrl(null)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Remove logo
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!previewPng}
              onClick={handleDownloadPng}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download PNG ({sizePx}px)</span>
            </button>

            <button
              type="button"
              disabled={!payload}
              onClick={handleDownloadSvg}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white disabled:opacity-40 text-slate-900 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download SVG</span>
            </button>

            <button
              type="button"
              disabled={!previewPng}
              onClick={() => setShowPrintSheet((v) => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white disabled:opacity-40 text-slate-900 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>{showPrintSheet ? 'Hide print layout' : 'Print-ready layout'}</span>
            </button>
          </div>
        </div>
      </div>

      {showPrintSheet && previewPng && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {([
                ['counter_a5', 'Counter Sign (A5)'],
                ['visiting_card', 'Visiting Card'],
                ['shop_sticker', 'Shop Sticker'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPrintFormat(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    printFormat === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-2"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          </div>

          <div className="flex justify-center py-4 bg-slate-50 rounded-xl border border-slate-200 print:bg-white print:border-0 print:p-0">
            <div
              className={`bg-white border border-slate-300 rounded-2xl flex flex-col items-center justify-between text-center p-6 ${
                printFormat === 'counter_a5'
                  ? 'w-[340px] min-h-[460px]'
                  : printFormat === 'visiting_card'
                  ? 'w-[340px] min-h-[200px] flex-row text-left gap-4'
                  : 'w-[280px] min-h-[320px]'
              }`}
            >
              <div className={printFormat === 'visiting_card' ? 'flex-1 space-y-1.5' : 'space-y-1'}>
                <h3 className="text-lg font-bold text-slate-900 leading-tight">
                  {businessName || 'Loom QR'}
                </h3>
                <p className="text-xs font-medium text-slate-700">{printCaption}</p>
                {combinedAccessory && scanVerified && <p className="text-xs">One QR. Every Connection.</p>}
                {printFormat === 'visiting_card' && (canonicalDisplayUrl || businessId) && (
                  <p className="text-[10px] font-mono text-slate-500 break-all pt-2">
                    {canonicalDisplayUrl || businessId}
                  </p>
                )}
              </div>

              <img
                src={previewPng}
                alt="Printable QR code"
                className={printFormat === 'visiting_card' ? 'w-32 h-32 shrink-0' : 'w-48 h-48 my-4'}
              />

              {printFormat !== 'visiting_card' && (
                <div className="space-y-1 w-full">
                  {(canonicalDisplayUrl || businessId) && (
                    <p className="text-[11px] font-mono text-slate-500 break-all">
                      {canonicalDisplayUrl || businessId}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500 no-print">
            Always scan-test printed codes with Android and iOS phone cameras before lamination or counter placement.
          </p>
        </div>
      )}
    </div>
  );
}
