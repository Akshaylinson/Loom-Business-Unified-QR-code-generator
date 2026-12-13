import { ArrowUpRight, Check, Copy, Wifi } from 'lucide-react';
import { useState } from 'react';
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
  if (!theme) return { iconBg: '#f1f5f9', iconFg: '#334155', rowBg: '#f8fafc', rowHover: '#f1f5f9', rowBorder: '#e2e8f0', headerText: '#64748b' };
  const isLight = getRelativeLuminance(theme.background_color) > 0.65;
  // accent bg = theme bg at 12% opacity over white, icon fg = theme font_color
  const hex = theme.background_color.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return {
    iconBg: `rgba(${r},${g},${b},${isLight ? 0.12 : 0.18})`,
    iconFg: theme.font_color,
    rowBg: `rgba(${r},${g},${b},0.04)`,
    rowHover: `rgba(${r},${g},${b},0.09)`,
    rowBorder: `rgba(${r},${g},${b},0.12)`,
    headerText: theme.font_color,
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

function WifiCopyButton({ item, useGenericIcon = false, tokens }: { item: LinkItem; useGenericIcon?: boolean; tokens: ReturnType<typeof themeTokens> }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      style={{ backgroundColor: tokens.rowBg, borderColor: tokens.rowBorder }}
      className="group min-h-[56px] w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors"
      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tokens.rowHover; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = tokens.rowBg; }}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: useGenericIcon ? tokens.iconBg : '#f0f9ff' }}>
          {useGenericIcon
            ? <Copy className="w-5 h-5" style={{ color: tokens.iconFg }} aria-hidden="true" />
            : <Wifi className="w-5 h-5" style={{ color: '#0ea5e9' }} aria-hidden="true" />}
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-slate-900 truncate">{item.label}</div>
          {item.description && <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>}
        </div>
      </div>
      {copied
        ? <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
        : <Copy className="w-4 h-4 text-slate-400 group-hover:text-slate-600 shrink-0 transition-colors" aria-hidden="true" />}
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

  return (
    <section aria-label={title} className="rounded-[22px] bg-white border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 sm:px-5 border-b border-slate-100">
        <h2 className="text-xs font-semibold tracking-wider uppercase" style={{ color: tokens.headerText, opacity: 0.55 }}>{title}</h2>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {wifiItems.map((item) => <WifiCopyButton key={item.id} item={item} tokens={tokens} />)}
        {copyItems.map((item) => <WifiCopyButton key={item.id} item={item} useGenericIcon tokens={tokens} />)}
        {validItems.map(({ item, resolved }) => (
          <a
            key={item.id}
            href={resolved.href}
            target={resolved.external ? '_blank' : undefined}
            rel={resolved.external ? 'noopener noreferrer' : undefined}
            onClick={() => onLinkClick?.(item)}
            style={{ backgroundColor: tokens.rowBg, borderColor: tokens.rowBorder }}
            className="group min-h-[56px] w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors"
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tokens.rowHover; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.backgroundColor = tokens.rowBg; }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors"
                style={(() => {
                  const s = getLinkIconStyle(item.type);
                  // Brand icons keep their own bg; generic types use theme-derived bg
                  return s.bg ? { background: s.bg } : { background: tokens.iconBg, color: tokens.iconFg };
                })()}
              >
                <LinkIcon type={item.type} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-slate-900 truncate">{item.label}</div>
                {item.description && (
                  <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>
                )}
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-slate-600 shrink-0 transition-colors" aria-hidden="true" />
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
