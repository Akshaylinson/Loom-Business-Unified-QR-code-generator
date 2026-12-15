import { PublicJsonSchema } from '@shared/schemas';
import type { PublicBusinessJson } from '@shared/types';
import { isValidUuid } from '@shared/utils';

export type ProfileLoadResult =
  | { kind: 'ok'; profile: PublicBusinessJson }
  | { kind: 'invalid_uuid' }
  | { kind: 'not_found' }
  | { kind: 'invalid_data' }
  | { kind: 'network_error'; message: string };

export async function fetchPublicBusinessProfile(
  businessId: string,
  signal?: AbortSignal,
  origin = '',
): Promise<ProfileLoadResult> {
  if (!isValidUuid(businessId)) {
    return { kind: 'invalid_uuid' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error('Request timed out')), 8000);

  const onExternalAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`${origin}/businesses/${businessId}.json`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
      signal: controller.signal,
    });

    if (res.status === 404) {
      return { kind: 'not_found' };
    }

    if (!res.ok) {
      return { kind: 'network_error', message: `Unable to load business profile (HTTP ${res.status}).` };
    }

    const contentType = res.headers.get('content-type') ?? '';
    const text = await res.text();

    // SPA fallback returns index.html with 200 OK when JSON does not exist on static hosts
    if (contentType.includes('text/html') || text.trimStart().startsWith('<')) {
      return { kind: 'not_found' };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      return { kind: 'invalid_data' };
    }

    const validated = PublicJsonSchema.safeParse(parsedJson);
    if (!validated.success) {
      return { kind: 'invalid_data' };
    }

    if (validated.data.business_id !== businessId) {
      return { kind: 'invalid_data' };
    }

    return { kind: 'ok', profile: validated.data };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (signal?.aborted) {
        throw err;
      }
      return { kind: 'network_error', message: 'Connection timed out while loading profile.' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { kind: 'network_error', message: 'You appear to be offline. Please check your connection.' };
    }
    return { kind: 'network_error', message: 'Unable to reach Loom right now. Please try again.' };
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
