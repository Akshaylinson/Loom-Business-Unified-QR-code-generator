import type { AnalyticsEventType, AttributionSource, LinkType } from '@shared/constants';
import { isValidUuid } from '@shared/utils';

const OPT_OUT_KEY = 'loom_analytics_opt_out';

export function isTelemetryOptedOut(): boolean {
  try {
    if (typeof navigator !== 'undefined') {
      const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
      if (nav.globalPrivacyControl === true || navigator.doNotTrack === '1') {
        return true;
      }
    }
    if (typeof localStorage !== 'undefined' && localStorage.getItem(OPT_OUT_KEY) === '1') {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function setTelemetryOptOut(optOut: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (optOut) {
        localStorage.setItem(OPT_OUT_KEY, '1');
      } else {
        localStorage.removeItem(OPT_OUT_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export interface TrackEventParams {
  businessId: string;
  eventType: AnalyticsEventType;
  linkId?: string;
  linkType?: LinkType;
  source?: AttributionSource;
  disabled?: boolean;
}

export function trackPublicEvent(params: TrackEventParams): void {
  if (params.disabled || isTelemetryOptedOut() || !isValidUuid(params.businessId)) {
    return;
  }
  if (typeof window === 'undefined') return;

  const eventId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : '00000000-0000-4000-8000-000000000000';

  const payload = JSON.stringify({
    businessId: params.businessId,
    eventType: params.eventType,
    ...(params.linkId && isValidUuid(params.linkId) ? { linkId: params.linkId } : {}),
    ...(params.linkType ? { linkType: params.linkType } : {}),
    ...(params.source ? { source: params.source } : {}),
    eventId,
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/v1/events', blob);
      if (sent) return;
    }
    void fetch('/api/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Telemetry failures never block navigation or payment
  }
}
