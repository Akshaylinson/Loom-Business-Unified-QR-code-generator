import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { LINK_TYPE_META } from '@shared/constants';
import type { LinkItem, ThemeConfig } from '@shared/types';
import { buildMailtoUri, buildTelUri, getRelativeLuminance, isSafeHttpsUrl, sortLinksStable } from '@shared/utils';
import { LinkIcon, getLinkIconStyle } from './LinkIcon';

interface LinkListProps {
  links: LinkItem[];
  theme?: ThemeConfig;
  onLinkClick?: (link: LinkItem) => void;
}

function themeTokens(theme?: ThemeConfig) {
  if (!theme) {
    return {
      accent: '#1e293b', onAccent: '#ffffff',
      rowBg: '#f8fafc', rowHover: '#f1f5f9', rowBorder: 'rgba(15,23,42,0.07)',
      iconBg: '#f1f5f9', iconFg: '#334155',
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
    iconBg: `rgba(${r},${g},${b},0.10)`,
    iconFg: accent,
  };
}

function resolveLinkHref(link: LinkItem): { href: string; external: boolean } | null {
  if (link.type === 'phone') {
    const raw = link.url.startsWith('tel:') ? link.url.slice(4) : link.url;
    const uri = buildTelUri(raw);
    return uri ? { href: uri, external: false } : null;
  }
  if (link.type === 'email') {
    const raw = link.url.startsWith('mailto:') ? link.url.slice(7) : link.url;
    const uri = buildMailtoUri(raw);
    return uri ? { href: uri, external: false } : null;
  }
  if (!isSafeHttpsUrl(link.url)) {
    return null;
  }
  return { href: link.url, external: true };
}

function WifiCopyButton({ item, useGenericIcon = false, tokens, onCopy }: { item: LinkItem; useGenericIcon?: boolean; tokens: ReturnType<typeof themeTokens>; onCopy?: () => void }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.url);
      onCopy?.();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      style={{ backgroundColor: tokens.rowBg, borderColor: tokens.accent, borderWidth: '1.5px' }}
      className="group min-h-[56px] w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors"
      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tokens.rowHover; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tokens.rowBg; }}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: tokens.iconBg, border: `1.5px solid ${tokens.accent}30` }}>
          <LinkIcon type={useGenericIcon ? 'custom' : 'wifi'} className="w-5 h-5" accentColor={tokens.accent} />
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-slate-900 truncate">{item.label}</div>
          {item.description && <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>}
        </div>
      </div>
      {copied
        ? <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
        : <Copy className="w-4 h-4 shrink-0 transition-colors" style={{ color: tokens.accent }} aria-hidden="true" />}
    </button>
  );
}

function LinkGroup({
  title,
  items,
  tokens,
  onLinkClick,
}: {
  title: string;
  items: LinkItem[];
  tokens: ReturnType<typeof themeTokens>;
  onLinkClick?: (link: LinkItem) => void;
}) {
  const wifiItems = items.filter((item) => item.type === 'wifi');
  const copyItems = items.filter((item) => item.type === 'custom' && !isSafeHttpsUrl(item.url));
  const validItems = items
    .filter((item) => item.type !== 'wifi' && !(item.type === 'custom' && !isSafeHttpsUrl(item.url)))
    .map((item) => ({ item, resolved: resolveLinkHref(item) }))
    .filter((entry): entry is { item: LinkItem; resolved: { href: string; external: boolean } } => entry.resolved !== null);

  if (wifiItems.length === 0 && copyItems.length === 0 && validItems.length === 0) return null;

  const cardStyle = { '--card-accent': tokens.accent, '--card-on-accent': tokens.onAccent } as CSSProperties;

  return (
    <section aria-label={title} style={cardStyle} className="rounded-[22px] bg-white border border-slate-200 shadow-sm overflow-hidden">
      <div
        className="flex items-center gap-2.5 rounded-t-[21px] px-4 py-3 sm:px-5"
        style={{ background: 'var(--card-accent)', borderBottom: '1px solid color-mix(in srgb, var(--card-on-accent) 15%, transparent)' }}
      >
        <h2
          className="text-xs font-bold tracking-widest uppercase"
          style={{ color: 'var(--card-on-accent)' }}
        >
          {title}
        </h2>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {wifiItems.map((item) => <WifiCopyButton key={item.id} item={item} tokens={tokens} onCopy={() => onLinkClick?.(item)} />)}
        {copyItems.map((item) => <WifiCopyButton key={item.id} item={item} useGenericIcon tokens={tokens} />)}
        {validItems.map(({ item, resolved }) => (
          <a
            key={item.id}
            href={resolved.href}
            target={resolved.external ? '_blank' : undefined}
            rel={resolved.external ? 'noopener noreferrer' : undefined}
            onClick={() => onLinkClick?.(item)}
            style={{ backgroundColor: tokens.rowBg, borderColor: tokens.accent, borderWidth: '1.5px' }}
            className="group min-h-[56px] w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors"
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tokens.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tokens.rowBg; }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: tokens.iconBg, border: `1.5px solid ${tokens.accent}30` }}
              >
                <LinkIcon type={item.type} className="w-5 h-5" accentColor={tokens.accent} />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-slate-900 truncate">{item.label}</div>
                {item.description && (
                  <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>
                )}
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 shrink-0 transition-colors" style={{ color: tokens.accent }} aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}

export function LinkList({ links, theme, onLinkClick }: LinkListProps) {
  const activeLinks = sortLinksStable(links.filter((l) => l.enabled));
  if (activeLinks.length === 0) return null;

  const tokens = themeTokens(theme);

  const connections = activeLinks.filter((l) => {
    const sec = LINK_TYPE_META[l.type].section;
    return sec === 'social' || sec === 'direct';
  });
  const explore = activeLinks.filter((l) => LINK_TYPE_META[l.type].section === 'explore');
  const reviews = activeLinks.filter((l) => LINK_TYPE_META[l.type].section === 'reviews');

  return (
    <div className="space-y-6">
      <LinkGroup title="Connect" items={connections} tokens={tokens} onLinkClick={onLinkClick} />
      <LinkGroup title="Explore" items={explore} tokens={tokens} onLinkClick={onLinkClick} />
      <LinkGroup title="Reviews" items={reviews} tokens={tokens} onLinkClick={onLinkClick} />
    </div>
  );
}
