import { useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { TAG_ID } from '@shared/nfc';
import { RefreshCw } from 'lucide-react';
import type { AttributionSource } from '@shared/constants';
import { ALLOWED_ATTRIBUTION_SOURCES } from '@shared/constants';
import { fetchPublicBusinessProfile, type ProfileLoadResult } from '@/services/profiles';
import { trackPublicEvent } from '@/services/telemetry';
import { BusinessProfileRenderer } from '@/components/BusinessProfileRenderer';
import { Unavailable } from './Unavailable';
import { NotFound } from './NotFound';

// React Router supplies a location object per navigation. Reuse its anonymous event
// ID if React remounts the profile during that navigation; reloads get a new ID.
const visitIds = new WeakMap<object,string>();

function parseSource(raw: string | null): AttributionSource {
  if (raw && (ALLOWED_ATTRIBUTION_SOURCES as readonly string[]).includes(raw)) {
    return raw as AttributionSource;
  }
  return 'direct';
}

export function BusinessProfilePage() {
  const location = useLocation();
  const { uuid } = useParams<{ uuid: string }>();
  const [searchParams] = useSearchParams();
  const [state, setState] = useState<{ uuid: string | undefined; result: ProfileLoadResult | null }>({
    uuid,
    result: null,
  });
  const [reloadToken, setReloadToken] = useState(0);
  const visitedKeyRef = useRef<string | null>(null);

  const source = parseSource(searchParams.get('src'));
  const rawTag = searchParams.get('tag') ?? '';
  const tagId = source === 'nfc' && TAG_ID.test(rawTag) ? rawTag : undefined;

  useEffect(() => {
    const controller = new AbortController();
    setState({ uuid, result: null });

    if (!uuid) {
      setState({ uuid, result: { kind: 'invalid_uuid' } });
      return () => controller.abort();
    }

    fetchPublicBusinessProfile(uuid, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({ uuid, result: res });
        }
      })
      .catch(() => {
        // Ignore abort errors on route transition
      });

    return () => controller.abort();
  }, [uuid, reloadToken]);

  useEffect(() => {
    // Ensure noindex meta tag on public business profiles
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');

    const res = state.uuid === uuid ? state.result : null;
    if (res?.kind === 'ok' && res.profile.status === 'active') {
      document.title = `${res.profile.business_name} — Loom`;
      const desc = res.profile.tagline || res.profile.description || `${res.profile.business_name} on Loom`;
      document.querySelector('meta[name="description"]')?.setAttribute('content', desc);

      const visitKey = `${location.key}:${res.profile.business_id}:${source}:${tagId ?? ''}:${reloadToken}`;
      if (visitedKeyRef.current !== visitKey) {
        visitedKeyRef.current = visitKey;
        let eventId = visitIds.get(location);
        if (!eventId && typeof crypto.randomUUID === 'function') {
          eventId = crypto.randomUUID();
          visitIds.set(location,eventId);
        }
        trackPublicEvent({
          eventId,
          businessId: res.profile.business_id,
          eventType: 'profile_visit',
          source, tagId,
        });
      }
    } else if (res?.kind === 'ok') {
      document.title = 'Unavailable — Loom';
    }

    return () => {
      meta?.setAttribute('content', 'index, follow');
    };
  }, [state, uuid, source, tagId, reloadToken, location]);

  const currentResult = state.uuid === uuid ? state.result : null;

  if (!currentResult) {
    return (
      <main className="min-h-screen bg-white max-w-[560px] mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-5" aria-busy="true">
        <div className="h-56 rounded-[22px] bg-slate-100 animate-pulse" />
        <div className="grid grid-cols-3 gap-2.5">
          <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
        </div>
        <div className="space-y-2.5">
          <div className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      </main>
    );
  }

  if (currentResult.kind === 'invalid_uuid' || currentResult.kind === 'not_found' || currentResult.kind === 'invalid_data') {
    return <NotFound reason={currentResult.kind} />;
  }

  if (currentResult.kind === 'network_error') {
    return (
      <main className="min-h-screen bg-white text-slate-900 flex items-center justify-center px-6 py-16">
        <div className="max-w-md w-full border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-semibold text-slate-900">Unable to load profile</h1>
          <p className="text-sm text-slate-600">{currentResult.message}</p>
          <button
            type="button"
            onClick={() => setReloadToken((t) => t + 1)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Try again</span>
          </button>
        </div>
      </main>
    );
  }

  const profile = currentResult.profile;
  if (profile.status === 'inactive' || profile.status === 'retired' || !('theme' in profile)) {
    return (
      <Unavailable
        status={profile.status === 'retired' ? 'retired' : 'inactive'}
        businessName={profile.business_name}
      />
    );
  }

  return (
    <BusinessProfileRenderer
      profile={profile}
      onTrack={(eventType, link) => {
        trackPublicEvent({
          businessId: profile.business_id,
          eventType, source, tagId,
          ...(link ? { linkId: link.id, linkType: link.type } : {}),
        });
      }}
    />
  );
}
