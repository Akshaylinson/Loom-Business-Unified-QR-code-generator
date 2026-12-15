import { useState } from 'react';
import { DEFAULT_PUBLIC_ORIGIN, STAGED_IMAGE_FILENAME_PATTERN } from '@shared/constants';

const PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || DEFAULT_PUBLIC_ORIGIN;

export function useIdentityImage(url: string | null | undefined, businessId: string, previewMode: boolean) {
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
