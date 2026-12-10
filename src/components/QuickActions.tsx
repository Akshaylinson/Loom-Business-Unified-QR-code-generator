import { Check, MapPin, MessageCircle, Phone, Share2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { BusinessProfile } from '@shared/types';
import { buildTelUri, buildWhatsAppUrl, generateVCard, isSafeHttpsUrl } from '@shared/utils';
import type { AnalyticsEventType } from '@shared/constants';

interface QuickActionsProps {
  profile: BusinessProfile;
  canonicalUrl: string;
  onTrack?: (eventType: AnalyticsEventType) => void;
}

export function QuickActions({ profile, canonicalUrl, onTrack }: QuickActionsProps) {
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

  return (
    <section aria-label="Quick actions" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {telUri && (
        <a
          href={telUri}
          onClick={() => onTrack?.('call_click')}
          className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <Phone className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
          <span>Call</span>
        </a>
      )}

      {waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onTrack?.('whatsapp_click')}
          className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>WhatsApp</span>
        </a>
      )}

      {directionsUrl && (
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onTrack?.('directions_click')}
          className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <MapPin className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
          <span>Directions</span>
        </a>
      )}

      <button
        type="button"
        onClick={handleSaveContact}
        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
      >
        <UserPlus className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
        <span>Save contact</span>
      </button>

      <button
        type="button"
        onClick={handleCopyLink}
        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
      >
        {copiedUrl ? (
          <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
        ) : (
          <Share2 className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
        )}
        <span>{copiedUrl ? 'Link copied' : 'Copy link'}</span>
      </button>
    </section>
  );
}
