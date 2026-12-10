import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ShieldCheck } from 'lucide-react';
import { QRPreview } from '@/components/QRPreview';
import { DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';
import {
  buildMailtoUri,
  buildTelUri,
  buildUpiIntentUri,
  buildWhatsAppUrl,
  buildWifiQrPayload,
  isSafeHttpsUrl,
  isValidE164Phone,
  isValidUpiVpa,
} from '@shared/utils';

type StandaloneMode = 'url' | 'text' | 'wifi' | 'tel' | 'email' | 'whatsapp' | 'vcard' | 'upi';

const MODES: Array<{ id: StandaloneMode; label: string }> = [
  { id: 'url', label: 'HTTPS URL' },
  { id: 'text', label: 'Plain Text' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'tel', label: 'Phone' },
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'vcard', label: 'vCard' },
  { id: 'upi', label: 'UPI Utility' },
];

export function StandaloneQRPage() {
  const [mode, setMode] = useState<StandaloneMode>('url');

  // Form states
  const [urlVal, setUrlVal] = useState(import.meta.env.VITE_PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN);
  const [textVal, setTextVal] = useState('');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiEnc, setWifiEnc] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [wifiHidden, setWifiHidden] = useState(false);
  const [phoneVal, setPhoneVal] = useState('+919847012345');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [waPhone, setWaPhone] = useState('+919847012345');
  const [waMsg, setWaMsg] = useState('');
  const [vcName, setVcName] = useState('');
  const [vcOrg, setVcOrg] = useState('');
  const [vcPhone, setVcPhone] = useState('');
  const [vcEmail, setVcEmail] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [upiAmount, setUpiAmount] = useState('');

  const { payload, error } = useMemo((): { payload: string; error: string | null } => {
    switch (mode) {
      case 'url': {
        const trimmed = urlVal.trim();
        if (!trimmed) return { payload: '', error: null };
        if (!isSafeHttpsUrl(trimmed)) {
          return { payload: '', error: 'Enter a valid HTTPS URL (starting with https://).' };
        }
        return { payload: trimmed, error: null };
      }
      case 'text': {
        if (!textVal) return { payload: '', error: null };
        if (textVal.length > 1000) return { payload: '', error: 'Plain text exceeds 1000 characters.' };
        return { payload: textVal, error: null };
      }
      case 'wifi': {
        if (!wifiSsid.trim()) return { payload: '', error: null };
        return {
          payload: buildWifiQrPayload({
            ssid: wifiSsid.trim(),
            password: wifiPass,
            encryption: wifiEnc,
            hidden: wifiHidden,
          }),
          error: null,
        };
      }
      case 'tel': {
        if (!phoneVal.trim()) return { payload: '', error: null };
        if (!isValidE164Phone(phoneVal)) {
          return { payload: '', error: 'Use international E.164 format, e.g. +919847012345.' };
        }
        return { payload: buildTelUri(phoneVal) ?? '', error: null };
      }
      case 'email': {
        if (!emailTo.trim()) return { payload: '', error: null };
        const base = buildMailtoUri(emailTo);
        if (!base) return { payload: '', error: 'Enter a valid email address.' };
        const full = emailSubject.trim()
          ? `${base}?subject=${encodeURIComponent(emailSubject.trim())}`
          : base;
        return { payload: full, error: null };
      }
      case 'whatsapp': {
        if (!waPhone.trim()) return { payload: '', error: null };
        const url = buildWhatsAppUrl(waPhone, waMsg);
        if (!url) return { payload: '', error: 'Enter WhatsApp number in E.164 format, e.g. +919847012345.' };
        return { payload: url, error: null };
      }
      case 'vcard': {
        if (!vcName.trim()) return { payload: '', error: null };
        const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${vcName.trim()}`];
        if (vcOrg.trim()) lines.push(`ORG:${vcOrg.trim()}`);
        if (vcPhone.trim()) {
          if (!isValidE164Phone(vcPhone)) {
            return { payload: '', error: 'Contact phone must be in E.164 format.' };
          }
          lines.push(`TEL;TYPE=WORK,VOICE:${vcPhone.trim()}`);
        }
        if (vcEmail.trim()) lines.push(`EMAIL;TYPE=WORK:${vcEmail.trim()}`);
        lines.push('END:VCARD');
        return { payload: lines.join('\r\n'), error: null };
      }
      case 'upi': {
        if (!upiId.trim() && !upiName.trim()) return { payload: '', error: null };
        if (!isValidUpiVpa(upiId)) return { payload: '', error: 'Enter a valid UPI ID (e.g. name@bank).' };
        if (!upiName.trim()) return { payload: '', error: 'Enter payee display name.' };
        const uri = buildUpiIntentUri({ upiId, payeeName: upiName, amount: upiAmount || null });
        if (!uri) return { payload: '', error: 'Invalid UPI details or INR amount.' };
        return { payload: uri, error: null };
      }
    }
  }, [mode, urlVal, textVal, wifiSsid, wifiPass, wifiEnc, wifiHidden, phoneVal, emailTo, emailSubject, waPhone, waMsg, vcName, vcOrg, vcPhone, vcEmail, upiId, upiName, upiAmount]);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200/80 bg-white sticky top-0 z-30 no-print">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Loom</span>
          </Link>
          <span className="text-sm font-semibold text-slate-900">Browser QR Studio</span>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span className="hidden sm:inline">Local only — inputs stay in your browser</span>
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        <div className="space-y-2 max-w-2xl no-print">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Standalone QR Generator
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Create clean PNG and SVG QR codes locally on your device. Nothing entered here is sent to Loom servers or analytics.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100 rounded-2xl w-fit no-print" role="tablist" aria-label="QR payload type">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                mode === m.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <section aria-label="QR input form" className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 no-print">
          {mode === 'url' && (
            <div>
              <label htmlFor="qr-url-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                HTTPS Destination URL
              </label>
              <input
                id="qr-url-input"
                type="url"
                value={urlVal}
                onChange={(e) => setUrlVal(e.target.value)}
                placeholder="https://example.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900"
              />
            </div>
          )}

          {mode === 'text' && (
            <div>
              <label htmlFor="qr-text-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Plain text content
              </label>
              <textarea
                id="qr-text-input"
                rows={3}
                value={textVal}
                onChange={(e) => setTextVal(e.target.value)}
                placeholder="Enter text to encode..."
                className="w-full p-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </div>
          )}

          {mode === 'wifi' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <span>Wi-Fi network name and password are encoded directly inside the QR payload and can be read by any QR scanner.</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="wifi-ssid" className="block text-xs font-medium text-slate-700 mb-1.5">Network SSID</label>
                  <input
                    id="wifi-ssid"
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="wifi-enc" className="block text-xs font-medium text-slate-700 mb-1.5">Security</label>
                  <select
                    id="wifi-enc"
                    value={wifiEnc}
                    onChange={(e) => setWifiEnc(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="WPA">WPA / WPA2</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Open (No Password)</option>
                  </select>
                </div>
                {wifiEnc !== 'nopass' && (
                  <div>
                    <label htmlFor="wifi-pass" className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
                    <input
                      id="wifi-pass"
                      type="text"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wifiHidden}
                  onChange={(e) => setWifiHidden(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Hidden SSID</span>
              </label>
            </div>
          )}

          {mode === 'tel' && (
            <div>
              <label htmlFor="qr-tel-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Telephone Number (E.164)
              </label>
              <input
                id="qr-tel-input"
                type="tel"
                value={phoneVal}
                onChange={(e) => setPhoneVal(e.target.value)}
                placeholder="+919847012345"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          )}

          {mode === 'email' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="qr-email-to" className="block text-xs font-medium text-slate-700 mb-1.5">Email address</label>
                <input
                  id="qr-email-to"
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="hello@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label htmlFor="qr-email-subj" className="block text-xs font-medium text-slate-700 mb-1.5">Subject (optional)</label>
                <input
                  id="qr-email-subj"
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
          )}

          {mode === 'whatsapp' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="qr-wa-phone" className="block text-xs font-medium text-slate-700 mb-1.5">WhatsApp Phone (E.164)</label>
                <input
                  id="qr-wa-phone"
                  type="tel"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="+919847012345"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="qr-wa-msg" className="block text-xs font-medium text-slate-700 mb-1.5">Prefilled message (optional)</label>
                <input
                  id="qr-wa-msg"
                  type="text"
                  value={waMsg}
                  onChange={(e) => setWaMsg(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
          )}

          {mode === 'vcard' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vc-name" className="block text-xs font-medium text-slate-700 mb-1.5">Full name / Business</label>
                <input id="vc-name" type="text" value={vcName} onChange={(e) => setVcName(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label htmlFor="vc-org" className="block text-xs font-medium text-slate-700 mb-1.5">Organization (optional)</label>
                <input id="vc-org" type="text" value={vcOrg} onChange={(e) => setVcOrg(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label htmlFor="vc-phone" className="block text-xs font-medium text-slate-700 mb-1.5">Phone (E.164, optional)</label>
                <input id="vc-phone" type="tel" value={vcPhone} onChange={(e) => setVcPhone(e.target.value)} placeholder="+919847012345" className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label htmlFor="vc-email" className="block text-xs font-medium text-slate-700 mb-1.5">Email (optional)</label>
                <input id="vc-email" type="email" value={vcEmail} onChange={(e) => setVcEmail(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
          )}

          {mode === 'upi' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="upi-id" className="block text-xs font-medium text-slate-700 mb-1.5">UPI VPA</label>
                <input id="upi-id" type="text" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="merchant@bank" className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label htmlFor="upi-pn" className="block text-xs font-medium text-slate-700 mb-1.5">Payee Name</label>
                <input id="upi-pn" type="text" value={upiName} onChange={(e) => setUpiName(e.target.value)} placeholder="Store Name" className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label htmlFor="upi-am" className="block text-xs font-medium text-slate-700 mb-1.5">Amount INR (optional)</label>
                <input id="upi-am" type="text" value={upiAmount} onChange={(e) => setUpiAmount(e.target.value)} placeholder="100.00" className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              {error}
            </p>
          )}
        </section>

        <QRPreview
          payload={payload}
          businessName={mode === 'upi' ? `${upiName || 'UPI Utility'} (Unverified)` : 'Loom QR'}
          paymentEnabled={false}
          unverifiedUtilityWarning={mode === 'upi'}
        />
      </main>
    </div>
  );
}
