import { LIMITS } from '../../src/shared/constants';

const PBKDF2_ITERATIONS = 100_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export async function hashPasswordPbkdf2(password: string, saltBytes?: Uint8Array): Promise<string> {
  const salt = saltBytes ?? crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBuf = new Uint8Array(salt).buffer;
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBuf, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    256,
  );
  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

export async function verifyPasswordPbkdf2(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') {
    return false;
  }
  const iterations = Number(parts[2]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000) {
    return false;
  }
  const saltHex = parts[3] ?? '';
  const expectedHex = parts[4] ?? '';
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return false;
  }
  const salt = fromHex(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBuf = new Uint8Array(salt).buffer;
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBuf, iterations },
    keyMaterial,
    256,
  );
  const derivedHex = toHex(new Uint8Array(bits));
  return timingSafeEqualStr(derivedHex, expectedHex.toLowerCase());
}

async function signHmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return toHex(new Uint8Array(sig));
}

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

export async function createSignedSession(username: string, secret: string): Promise<{
  token: string;
  csrfToken: string;
  expiresAt: string;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + LIMITS.SESSION_TTL_SECONDS;
  const payload: SessionPayload = {
    sub: username,
    iat: nowSec,
    exp,
    jti: crypto.randomUUID(),
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = await signHmacHex(secret, `session:${encoded}`);
  const csrfToken = await signHmacHex(secret, `csrf:${payload.jti}:${username}`);
  return {
    token: `${encoded}.${sig}`,
    csrfToken,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export async function verifySignedSession(
  token: string | undefined | null,
  secret: string,
): Promise<{ payload: SessionPayload; csrfToken: string } | null> {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = await signHmacHex(secret, `session:${encoded}`);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as SessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.exp || !parsed.jti || parsed.exp <= nowSec) {
      return null;
    }
    const csrfToken = await signHmacHex(secret, `csrf:${parsed.jti}:${parsed.sub}`);
    return { payload: parsed, csrfToken };
  } catch {
    return null;
  }
}

export async function createReauthProof(
  secret: string,
  username: string,
  action: string,
  businessId?: string,
): Promise<{ proof: string; expiresAt: string }> {
  const exp = Math.floor(Date.now() / 1000) + LIMITS.REAUTH_TTL_SECONDS;
  const payload = { sub: username, action, businessId: businessId ?? '*', exp, nonce: crypto.randomUUID() };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = await signHmacHex(secret, `reauth:${encoded}`);
  return { proof: `${encoded}.${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
}

export async function verifyReauthProof(
  proof: string | undefined | null,
  secret: string,
  expectedUsername: string,
  expectedAction: string,
  expectedBusinessId?: string,
): Promise<boolean> {
  if (!proof) return false;
  const dot = proof.indexOf('.');
  if (dot <= 0) return false;
  const encoded = proof.slice(0, dot);
  const sig = proof.slice(dot + 1);
  const expectedSig = await signHmacHex(secret, `reauth:${encoded}`);
  if (!timingSafeEqualStr(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as {
      sub: string;
      action: string;
      businessId: string;
      exp: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) return false;
    if (parsed.sub !== expectedUsername) return false;
    if (parsed.action !== expectedAction) return false;
    if (expectedBusinessId && parsed.businessId !== '*' && parsed.businessId !== expectedBusinessId) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class SlidingWindowLimiter {
  private nextCleanup = 0;
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly maxAttempts: number, private readonly windowMs: number) {}

  check(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (prev.length >= this.maxAttempts) {
      const oldest = prev[0] ?? now;
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    if (now >= this.nextCleanup) {
      for (const [bucket, times] of this.buckets) {
        if ((times[times.length - 1] ?? 0) <= cutoff) this.buckets.delete(bucket);
      }
      this.nextCleanup = now + this.windowMs;
    }
    const prev = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    prev.push(now);
    this.buckets.set(key, prev);
  }

  clear(key: string): void {
    this.buckets.delete(key);
  }
}
