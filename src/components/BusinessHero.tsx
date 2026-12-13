import { useEffect, useId, useState } from 'react';
import { Check, Clock, MapPin, Phone, Share2 } from 'lucide-react';
import type { BusinessProfile } from '@shared/types';
import { getRelativeLuminance } from '@shared/utils';
import { ensureHeroFontLoaded, getFontFamilyCss } from '@/utils/fonts';
import { DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';

const PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;

function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/assets/')) return `${PUBLIC_ORIGIN}${url}`;
  return url;
}

interface BusinessHeroProps {
  profile: BusinessProfile;
  canonicalUrl: string;
  onShare?: () => void;
}

export function BusinessHero({ profile, canonicalUrl, onShare }: BusinessHeroProps) {
  const [copied, setCopied] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const descriptionId = useId();
  const words = profile.description?.match(/\S+/g) ?? [];
  const hasLongDescription = words.length > 10;

  useEffect(() => {
    void ensureHeroFontLoaded(profile.theme.font_family);
  }, [profile.theme.font_family]);

  useEffect(() => {
    setLogoError(false);
  }, [profile.logo_url]);

  const isLightBg = getRelativeLuminance(profile.theme.background_color) > 0.65;
  const fontFamily = getFontFamilyCss(profile.theme.font_family);

  const handleShare = async () => {
    onShare?.();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: profile.business_name,
          text: profile.tagline ?? profile.business_name,
          url: canonicalUrl,
        });
        return;
      }
    } catch {
      // Fall back to clipboard if user cancels or share fails
    }
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section
      aria-label="Business identity"
      style={{
        backgroundColor: profile.theme.background_color,
        color: profile.theme.font_color,
        fontFamily,
      }}
      className={`relative w-full rounded-[22px] p-6 sm:p-7 transition-colors ${
        isLightBg
          ? 'border border-slate-200 shadow-[0_14px_34px_-14px_rgba(15,23,42,0.1)]'
          : 'shadow-[0_18px_42px_-14px_rgba(15,23,42,0.22)]'
      }`}
    >
      <div className="flex items-center gap-4">
        {profile.logo_url && !logoError ? (
          <img
            src={resolveAssetUrl(profile.logo_url) ?? ''}
            alt={`${profile.business_name} logo`}
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="w-16 h-16 rounded-2xl object-cover shrink-0 bg-white/10 border border-black/10"
          />
        ) : (
          <div
            aria-hidden="true"
            style={{
              borderColor: isLightBg ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.22)',
              backgroundColor: isLightBg ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.1)',
            }}
            className="w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 text-xl font-semibold"
          >
            {profile.business_name.trim().charAt(0).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          {profile.category && (
            <p className="text-xs font-medium tracking-wide opacity-80 mb-1 truncate">
              {profile.category}
            </p>
          )}
          <h1 className="text-2xl sm:text-[26px] font-bold leading-tight tracking-tight">
            {profile.business_name}
          </h1>
        </div>
      </div>

      {profile.tagline && (
        <p className="mt-4 text-[15px] font-medium leading-snug opacity-95">
          {profile.tagline}
        </p>
      )}

      {words.length > 0 && (
        <p className="mt-2 text-sm leading-relaxed break-words">
          <span id={descriptionId} className="opacity-85">
            {hasLongDescription && !descriptionExpanded ? words.slice(0, 10).join(' ') + '…' : profile.description}
          </span>
          {hasLongDescription && (
            <button
              type="button"
              aria-expanded={descriptionExpanded}
              aria-controls={descriptionId}
              onClick={() => setDescriptionExpanded(!descriptionExpanded)}
              className="ms-1 min-h-6 rounded-sm font-bold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {descriptionExpanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </p>
      )}

      {(profile.contact.address || profile.contact.phone || profile.contact.opening_hours) && (
        <div
          style={{
            borderColor: isLightBg ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.16)',
          }}
          className="mt-5 pt-4 border-t flex items-end gap-2"
        >
          <div className="flex flex-col gap-2 text-xs sm:text-[13px] opacity-90 flex-1">
            {profile.contact.address && (
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                <span>{profile.contact.address}</span>
              </div>
            )}
            {profile.contact.phone && (
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 shrink-0 opacity-80" aria-hidden="true" />
                <span className="font-mono">{profile.contact.phone}</span>
              </div>
            )}
            {profile.contact.opening_hours && (
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0 opacity-80" aria-hidden="true" />
                <span>{profile.contact.opening_hours}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleShare}
            aria-label={copied ? 'Link copied' : `Share ${profile.business_name}`}
            title={copied ? 'Link copied' : 'Share'}
            style={{
              borderColor: isLightBg ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.25)',
              backgroundColor: isLightBg ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.12)',
            }}
            className="size-9 rounded-full border inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
          >
            {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Share2 className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      )}
    </section>
  );
}
