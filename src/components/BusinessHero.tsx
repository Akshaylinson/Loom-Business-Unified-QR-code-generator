import { useEffect, useId, useState } from 'react';
import { Check, Clock, MapPin, Phone, Share2 } from 'lucide-react';
import type { BusinessProfile } from '@shared/types';
import { getRelativeLuminance } from '@shared/utils';
import { ensureHeroFontLoaded, getFontFamilyCss } from '@/utils/fonts';
import { DEFAULT_PUBLIC_ORIGIN, STAGED_IMAGE_FILENAME_PATTERN } from '@shared/constants';

const PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;

function useIdentityImage(url: string | null | undefined, businessId: string, previewMode: boolean) {
  const [failed, setFailed] = useState<string[]>([]);
  const candidates: string[] = [];
  if (url) {
    const prefix = `/assets/businesses/${businessId}/`;
    const filename = url.slice(prefix.length);
    if (previewMode && url.startsWith(prefix) && STAGED_IMAGE_FILENAME_PATTERN.test(filename)) {
      candidates.push(`/api/v1/admin/businesses/${businessId}/assets/${filename}`);
    }
    candidates.push(url);
    if (url.startsWith('/assets/') && PUBLIC_ORIGIN !== window.location.origin) {
      candidates.push(`${PUBLIC_ORIGIN}${url}`);
    }
  }
  const src = candidates.find((candidate) => !failed.includes(candidate));
  return { src, onError: () => { if (src) setFailed((urls) => [...urls, src]); } };
}

interface BusinessHeroProps {
  profile: BusinessProfile;
  canonicalUrl: string;
  previewMode?: boolean;
  onShare?: () => void;
}

export function BusinessHero({ profile, canonicalUrl, previewMode = false, onShare }: BusinessHeroProps) {
  const [copied, setCopied] = useState(false);
  const logo = useIdentityImage(profile.logo_url, profile.business_id, previewMode);
  const cover = useIdentityImage(profile.cover_url, profile.business_id, previewMode);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const descriptionId = useId();
  const words = profile.description?.match(/\S+/g) ?? [];
  const hasLongDescription = words.length > 10;

  useEffect(() => {
    void ensureHeroFontLoaded(profile.theme.font_family);
  }, [profile.theme.font_family]);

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
      className={`@container relative w-full overflow-hidden rounded-[22px] transition-colors ${
        isLightBg
          ? 'border border-slate-200 shadow-[0_14px_34px_-14px_rgba(15,23,42,0.1)]'
          : 'shadow-[0_18px_42px_-14px_rgba(15,23,42,0.22)]'
      }`}
    >
      <div className="aspect-[3/1] w-full" style={{ backgroundColor: profile.theme.background_color }}>
        {cover.src && <img {...cover} alt="" className="block size-full object-cover" />}
      </div>

      <div
        className="relative -mt-2 rounded-t-[18px] px-[5%] pb-5 sm:pb-6"
        style={{ backgroundColor: profile.theme.background_color }}
      >
        <div className="flex items-start gap-[4%]">
          <div
            className="relative -mt-[4%] grid aspect-square w-[clamp(5rem,27cqw,7.5rem)] shrink-0 place-items-center overflow-hidden rounded-full border-[5px] bg-white text-3xl font-semibold text-slate-800 shadow-sm"
            style={{ borderColor: profile.theme.background_color }}
          >
            {logo.src ? (
              <img {...logo} alt={`${profile.business_name} logo`} referrerPolicy="no-referrer" className="size-full object-contain" />
            ) : (
              <span aria-hidden="true">{profile.business_name.trim().charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0 flex-1 pt-3 pb-1">
            <h1 className="text-[clamp(1.0625rem,5.5cqw,1.625rem)] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">
              {profile.business_name}
            </h1>
            {(profile.tagline || profile.category) && (
              <p className="mt-1 text-sm leading-snug opacity-95 [overflow-wrap:anywhere]">
                {profile.tagline || profile.category}
              </p>
            )}
          </div>
        </div>

        {profile.tagline && profile.category && (
          <p className="mt-3 text-xs font-medium leading-snug opacity-80 break-words">{profile.category}</p>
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
      </div>
    </section>
  );
}
