import { Check, Mail, MapPin, MessageCircle, Phone, Share2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { BusinessProfile } from '@shared/types';
import { buildTelUri, buildWhatsAppUrl, generateVCard, isSafeHttpsUrl } from '@shared/utils';
import type { AnalyticsEventType } from '@shared/constants';

interface QuickActionsProps {
  profile: BusinessProfile;
  canonicalUrl: string;
  emailUri?: string | null;
  onEmailClick?: () => void;
  onTrack?: (eventType: AnalyticsEventType) => void;
}

export function QuickActions({ profile, canonicalUrl, emailUri, onEmailClick, onTrack }: QuickActionsProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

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

  return (
    <section aria-label="Quick actions" className="rounded-[22px] bg-white border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 sm:px-5 border-b border-slate-100">
        <h2 className="text-xs font-semibold tracking-wider uppercase text-slate-500">Actions</h2>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {telUri && (
          <a href={telUri} onClick={() => onTrack?.('call_click')}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
              <Phone className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900">Call</span>
          </a>
        )}
        {waUrl && (
          <a href={waUrl} target="_blank" rel="noopener noreferrer" onClick={() => onTrack?.('whatsapp_click')}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-600 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600 transition-colors">
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900">WhatsApp</span>
          </a>
        )}
        {directionsUrl && (
          <a href={directionsUrl} target="_blank" rel="noopener noreferrer" onClick={() => onTrack?.('directions_click')}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
              <MapPin className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900">Directions</span>
          </a>
        )}
        {emailUri && (
          <a href={emailUri} onClick={onEmailClick}
            className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
              <Mail className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-medium text-slate-900 truncate">{profile.contact.email}</span>
          </a>
        )}
        <button type="button" onClick={handleSaveContact}
          className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
            <UserPlus className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="text-[15px] font-medium text-slate-900">Save contact</span>
        </button>
        <button type="button" onClick={handleCopyLink}
          className="group min-h-[52px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center gap-3.5 transition-colors">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
            {copiedUrl ? <Check className="w-5 h-5 text-emerald-600" aria-hidden="true" /> : <Share2 className="w-5 h-5" aria-hidden="true" />}
          </div>
          <span className="text-[15px] font-medium text-slate-900">{copiedUrl ? 'Link copied' : 'Copy link'}</span>
        </button>
      </div>
    </section>
  );
}
