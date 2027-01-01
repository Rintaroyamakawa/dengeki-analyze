import crypto from 'node:crypto';

const RATE_LIMIT_MAX_BUCKETS = 5000;
const rateLimitStore = new Map<string, number[]>();

export function subscriptionEndpointToSecureDocId(endpoint: string): string {
  const hex = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
  return `sub2_${hex}`;
}

export function isValidPushKeyFormat(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= 16 &&
    trimmed.length <= 220 &&
    /^[A-Za-z0-9\-_=]+$/.test(trimmed)
  );
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getExpectedHost(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const rawHost = forwardedHost || request.headers.get('host') || '';
  return rawHost.split(',')[0].trim().toLowerCase();
}

export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const expectedHost = getExpectedHost(request);
  const origin = (request.headers.get('origin') || '').trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return Boolean(expectedHost) && originHost === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = (request.headers.get('referer') || '').trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return Boolean(expectedHost) && refererHost === expectedHost;
    } catch {
      return false;
    }
  }

  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (!isProd) {
    return true;
  }
  return secFetchSite === 'same-origin';
}

function getClientIpKey(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function checkIpRateLimit(
  request: Request,
  scope: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${scope}:${getClientIpKey(request)}`;
  const cutoff = now - windowMs;

  if (rateLimitStore.size > RATE_LIMIT_MAX_BUCKETS) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        rateLimitStore.delete(k);
      } else {
        rateLimitStore.set(k, fresh);
      }
    }
  }

  const prev = rateLimitStore.get(key) ?? [];
  const fresh = prev.filter((t) => t > cutoff);
  if (fresh.length >= maxRequests) {
    const oldest = fresh[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitStore.set(key, fresh);
    return { allowed: false, retryAfterSec };
  }

  fresh.push(now);
  rateLimitStore.set(key, fresh);
  return { allowed: true, retryAfterSec: 0 };
}
