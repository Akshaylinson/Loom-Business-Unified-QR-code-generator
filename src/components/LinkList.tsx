import { ArrowUpRight, Check, Copy, Wifi } from 'lucide-react';
import { useState } from 'react';
import { LINK_TYPE_META } from '@shared/constants';
import type { LinkItem } from '@shared/types';
import { buildMailtoUri, buildTelUri, isSafeHttpsUrl, sortLinksStable } from '@shared/utils';
import { LinkIcon, getLinkIconStyle } from './LinkIcon';

interface LinkListProps {
  links: LinkItem[];
  onLinkClick?: (link: LinkItem) => void;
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

function WifiCopyButton({ item, useGenericIcon = false }: { item: LinkItem; useGenericIcon?: boolean }) {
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
      className="group min-h-[56px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center justify-between gap-3 transition-colors"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: useGenericIcon ? '#f1f5f9' : '#f0f9ff' }}>
          {useGenericIcon
            ? <Copy className="w-5 h-5 text-slate-500" aria-hidden="true" />
            : <Wifi className="w-5 h-5" style={{ color: '#0ea5e9' }} aria-hidden="true" />}
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-slate-900 truncate">{item.label}</div>
          {item.description && <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>}
        </div>
      </div>
      {copied
        ? <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
        : <Copy className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0 transition-colors" aria-hidden="true" />}
    </button>
  );
}

function LinkGroup({
  title,
  items,
  onLinkClick,
}: {
  title: string;
  items: LinkItem[];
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
        <h2 className="text-xs font-semibold tracking-wider uppercase text-slate-500">{title}</h2>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {wifiItems.map((item) => <WifiCopyButton key={item.id} item={item} />)}
        {copyItems.map((item) => <WifiCopyButton key={item.id} item={item} useGenericIcon />)}
        {validItems.map(({ item, resolved }) => (
          <a
            key={item.id}
            href={resolved.href}
            target={resolved.external ? '_blank' : undefined}
            rel={resolved.external ? 'noopener noreferrer' : undefined}
            onClick={() => onLinkClick?.(item)}
            className="group min-h-[56px] w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-100 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors"
                style={(() => {
                  const s = getLinkIconStyle(item.type);
                  return s.bg ? { background: s.bg, color: s.fg } : { backgroundColor: '#f1f5f9', color: '#334155' };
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
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0 transition-colors" aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}

export function LinkList({ links, onLinkClick }: LinkListProps) {
  const activeLinks = sortLinksStable(links.filter((l) => l.enabled));
  if (activeLinks.length === 0) return null;

  const connections = activeLinks.filter((l) => {
    const sec = LINK_TYPE_META[l.type].section;
    return sec === 'social' || sec === 'direct';
  });
  const explore = activeLinks.filter((l) => LINK_TYPE_META[l.type].section === 'explore');
  const reviews = activeLinks.filter((l) => LINK_TYPE_META[l.type].section === 'reviews');

  return (
    <div className="space-y-6">
      <LinkGroup title="Connect" items={connections} onLinkClick={onLinkClick} />
      <LinkGroup title="Explore" items={explore} onLinkClick={onLinkClick} />
      <LinkGroup title="Reviews" items={reviews} onLinkClick={onLinkClick} />
    </div>
  );
}
