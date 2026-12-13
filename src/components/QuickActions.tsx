import { ArrowUpRight, Check, Mail, MapPin, Phone, Share2, UserPlus } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import type { BusinessProfile, ThemeConfig } from '@shared/types';
import { buildTelUri, buildWhatsAppUrl, generateVCard, getRelativeLuminance, isSafeHttpsUrl } from '@shared/utils';
import type { AnalyticsEventType } from '@shared/constants';

function themeTokens(theme?: ThemeConfig) {
  if (!theme) {
    return {
      accent: '#1e293b', onAccent: '#ffffff',
      rowBg: '#f8fafc', rowHover: '#f1f5f9', rowBorder: 'rgba(15,23,42,0.07)',
    };
  }
  const darkBg = getRelativeLuminance(theme.background_color) < getRelativeLuminance(theme.font_color);
  const accent = darkBg ? theme.background_color : theme.font_color;
  const onAccent = darkBg ? theme.font_color : theme.background_color;
  const hex = theme.background_color.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return {
    accent,
    onAccent,
    rowBg: `rgba(${r},${g},${b},0.04)`,
    rowHover: `rgba(${r},${g},${b},0.09)`,
    rowBorder: `rgba(${r},${g},${b},0.10)`,
  };
}

interface QuickActionsProps {
  profile: BusinessProfile;
  canonicalUrl: string;
  theme?: ThemeConfig;
  emailUri?: string | null;
  onEmailClick?: () => void;
  onTrack?: (eventType: AnalyticsEventType) => void;
}

export function QuickActions({ profile, canonicalUrl, theme, emailUri, onEmailClick, onTrack }: QuickActionsProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const tok = themeTokens(theme);

  const telUri = profile.contact.phone ? buildTelUri(profile.contact.phone) : null;
  const waUrl = profile.contact.whatsapp ? buildWhatsAppUrl(profile.contact.whatsapp) : null;
  const directionsUrl =
    profile.contact.location_url && isSafeHttpsUrl(profile.contact.location_url)
      ? profile.contact.location_url
      : null;

  const handleSaveContact = () => {
    onTrack?.('save_contact');
    const vcf = generateVCard(profile, canonicalUrl);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = profile.business_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contact';
    a.href = url;
    a.download = `${slug}.vcf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyLink = async () => {
    onTrack?.('share_click');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: profile.business_name, url: canonicalUrl });
        return;
      }
    } catch {
      // Fallback to copy
    }
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const hasAny = telUri || waUrl || directionsUrl || emailUri;
  if (!hasAny) return null;

  const cardStyle = { '--card-accent': tok.accent, '--card-on-accent': tok.onAccent } as CSSProperties;

  return (
    <section aria-label="Quick actions" style={cardStyle} className="rounded-[22px] bg-white border border-slate-200 shadow-sm overflow-hidden">
      <div
        className="flex items-center gap-2.5 rounded-t-[21px] px-4 py-3 sm:px-5"
        style={{ background: 'var(--card-accent)', borderBottom: '1px solid color-mix(in srgb, var(--card-on-accent) 15%, transparent)' }}
      >
        <h2 className="text-xs font-bold tracking-widest uppercase" style={{ color: 'var(--card-on-accent)' }}>Actions</h2>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {telUri && (
          <a href={telUri} onClick={() => onTrack?.('call_click')}
            style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowBg; }}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
              <Phone className="w-5 h-5" style={{ color: tok.accent }} aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900">Call</span>
            <ArrowUpRight className="w-4 h-4 ml-auto shrink-0" style={{ color: tok.accent }} aria-hidden="true" />
          </a>
        )}
        {waUrl && (
          <a href={waUrl} target="_blank" rel="noopener noreferrer" onClick={() => onTrack?.('whatsapp_click')}
            style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowBg; }}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill={tok.accent} aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
            </div>
            <span className="text-[15px] font-medium text-slate-900">WhatsApp</span>
            <ArrowUpRight className="w-4 h-4 ml-auto shrink-0" style={{ color: tok.accent }} aria-hidden="true" />
          </a>
        )}
        {directionsUrl && (
          <a href={directionsUrl} target="_blank" rel="noopener noreferrer" onClick={() => onTrack?.('directions_click')}
            style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowBg; }}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
              <MapPin className="w-5 h-5" style={{ color: tok.accent }} aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900">Directions</span>
            <ArrowUpRight className="w-4 h-4 ml-auto shrink-0" style={{ color: tok.accent }} aria-hidden="true" />
          </a>
        )}
        {emailUri && (
          <a href={emailUri} onClick={onEmailClick}
            style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tok.rowBg; }}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
              <Mail className="w-5 h-5" style={{ color: tok.accent }} aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900 truncate">{profile.contact.email}</span>
            <ArrowUpRight className="w-4 h-4 ml-auto shrink-0" style={{ color: tok.accent }} aria-hidden="true" />
          </a>
        )}
        <button type="button" onClick={handleSaveContact}
          style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tok.rowHover; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tok.rowBg; }}
          className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
            <UserPlus className="w-5 h-5" style={{ color: tok.accent }} aria-hidden="true" />
          </div>
          <span className="text-[15px] font-medium text-slate-900">Save contact</span>
        </button>
        <button type="button" onClick={handleCopyLink}
          style={{ backgroundColor: tok.rowBg, borderColor: tok.accent, borderWidth: '1.5px' }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tok.rowHover; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tok.rowBg; }}
          className="group min-h-[52px] w-full px-4 py-3 rounded-xl border flex items-center gap-3.5 transition-colors">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tok.rowBg, border: `1.5px solid ${tok.accent}30` }}>
            {copiedUrl
              ? <Check className="w-5 h-5 text-emerald-600" aria-hidden="true" />
              : <Share2 className="w-5 h-5" style={{ color: tok.accent }} aria-hidden="true" />}
          </div>
          <span className="text-[15px] font-medium text-slate-900">{copiedUrl ? 'Link copied' : 'Copy link'}</span>
        </button>
      </div>
    </section>
  );
}
