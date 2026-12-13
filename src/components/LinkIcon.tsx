import type { LinkType } from '@shared/constants';

const CDN = 'https://cdn.simpleicons.org';

const WIFI_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="#0ea5e9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1" fill="#0ea5e9"/></svg>`;

const BRAND_ICON: Partial<Record<LinkType, { src: string; bg: string }>> = {
  instagram:      { src: `${CDN}/instagram/E1306C`,      bg: '#fdf2f8' },
  facebook:       { src: `${CDN}/facebook/1877f2`,       bg: '#eff6ff' },
  whatsapp:       { src: `${CDN}/whatsapp/25d366`,       bg: '#f0fdf4' },
  youtube:        { src: `${CDN}/youtube/ff0000`,        bg: '#fff1f2' },
  linkedin:       { src: `${CDN}/linkedin/0a66c2`,       bg: '#eff6ff' },
  x:              { src: `${CDN}/x/000000`,              bg: '#f8fafc' },
  telegram:       { src: `${CDN}/telegram/26a5e4`,       bg: '#f0f9ff' },
  google_maps:    { src: `${CDN}/googlemaps/EA4335`,     bg: '#fff1f2' },
  google_reviews: { src: `${CDN}/google/4285F4`,         bg: '#eff6ff' },
  email:          { src: `${CDN}/gmail/EA4335`,          bg: '#fff1f2' },
  website:        { src: `${CDN}/googlechrome/4285F4`,   bg: '#eff6ff' },
  digital_menu:   { src: `${CDN}/notion/000000`,         bg: '#f8fafc' },
  catalogue:      { src: `${CDN}/googledrive/4285F4`,    bg: '#eff6ff' },
  booking:        { src: `${CDN}/googlecalendar/4285F4`, bg: '#eff6ff' },
};

export function LinkIcon({ type, className = 'w-5 h-5' }: { type: LinkType; className?: string }) {
  if (type === 'wifi') {
    return <span className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: WIFI_ICON }} />;
  }
  const brand = BRAND_ICON[type];
  if (brand) {
    return (
      <img
        src={brand.src}
        alt=""
        aria-hidden="true"
        className={className}
        style={{ objectFit: 'contain' }}
        loading="lazy"
        onError={(e) => {
          const img = e.currentTarget;
          img.style.display = 'none';
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('stroke-width', '2');
          svg.setAttribute('stroke-linecap', 'round');
          svg.setAttribute('stroke-linejoin', 'round');
          svg.setAttribute('aria-hidden', 'true');
          svg.setAttribute('class', img.className);
          svg.innerHTML = '<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>';
          img.parentNode?.insertBefore(svg, img);
        }}
      />
    );
  }
  // phone / custom fallback
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1.27h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.91a16 16 0 0 0 6.16 6.16l.91-.91a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
    </svg>
  );
}

export function getLinkIconStyle(type: LinkType): { bg: string; fg: string } {
  if (type === 'wifi') return { bg: '#f0f9ff', fg: 'transparent' };
  const brand = BRAND_ICON[type];
  return brand ? { bg: brand.bg, fg: 'transparent' } : { bg: '', fg: '' };
}
