import { Mail } from 'lucide-react';
import { DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';
import type { AnalyticsEventType } from '@shared/constants';
import type { BusinessProfile, LinkItem } from '@shared/types';
import { buildCanonicalProfileUrl, buildMailtoUri, getRelativeLuminance } from '@shared/utils';
import { BusinessHero } from './BusinessHero';
import { Footer } from './Footer';
import { LinkList } from './LinkList';
import { PaymentCard } from './PaymentCard';
import { QuickActions } from './QuickActions';

interface BusinessProfileRendererProps {
  profile: BusinessProfile;
  previewMode?: boolean;
  onTrack?: (eventType: AnalyticsEventType, link?: LinkItem) => void;
}

export function BusinessProfileRenderer({
  profile,
  previewMode = false,
  onTrack,
}: BusinessProfileRendererProps) {
  const configuredOrigin =
    (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;
  const canonicalUrl = buildCanonicalProfileUrl(configuredOrigin, profile.business_id);
  const emailUri = profile.contact.email ? buildMailtoUri(profile.contact.email) : null;

  const isDarkTheme = getRelativeLuminance(profile.theme.background_color) < 0.15;
  const gridColor = isDarkTheme ? 'rgba(255,255,255,0.06)' : '#e2e8f0';
  const gridOpacity = isDarkTheme ? 1 : 0.7;

  return (
    <div className="min-h-screen text-slate-900 relative" style={{ backgroundColor: profile.theme.background_color }}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: `linear-gradient(to right, ${gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
          backgroundSize: '32px 32px',
          opacity: gridOpacity,
        }}
      />
      <main className="relative z-10 max-w-[560px] mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-8 space-y-6">
        <BusinessHero
          key={profile.business_id}
          profile={profile}
          canonicalUrl={canonicalUrl}
          onShare={() => onTrack?.('share_click')}
        />

        <PaymentCard
          payment={profile.payment}
          businessName={profile.business_name}
          theme={profile.theme}
          previewMode={previewMode}
          onTrack={(ev) => onTrack?.(ev)}
        />

        <LinkList
          links={profile.links}
          onLinkClick={(link) => {
            if (link.type === 'google_reviews') {
              onTrack?.('review_click', link);
            } else {
              onTrack?.('link_click', link);
            }
          }}
        />

        <QuickActions
          profile={profile}
          canonicalUrl={canonicalUrl}
          onTrack={(ev) => onTrack?.(ev)}
        />

        {emailUri && (
          <section aria-label="Business email" className="pt-2">
            <a
              href={emailUri}
              onClick={() => onTrack?.('email_click')}
              className="min-h-[48px] w-full px-4 py-3 rounded-2xl border border-slate-200 hover:border-slate-300 bg-white flex items-center gap-3 text-sm text-slate-700 hover:text-slate-900 transition-colors"
            >
              <Mail className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <span className="truncate">{profile.contact.email}</span>
            </a>
          </section>
        )}

        <Footer minimal />
      </main>
    </div>
  );
}
