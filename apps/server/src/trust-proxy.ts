import type { INestApplication } from '@nestjs/common';

/**
 * TRUST_PROXY = number of reverse-proxy hops in front of the server (e.g. 1). Unset, 0 or invalid keeps Express'
 * default: X-Forwarded-For is ignored and request.ip is the socket address.
 */
export function parseTrustProxy(value: string | undefined): number | null {
  if (!value || !/^\d{1,2}$/.test(value.trim())) return null;
  const hops = Number(value.trim());
  return hops > 0 ? hops : null;
}

export function applyTrustProxy(app: INestApplication, value = process.env.TRUST_PROXY): number | null {
  const hops = parseTrustProxy(value);
  if (hops !== null) (app.getHttpAdapter().getInstance() as { set(name: string, value: unknown): void }).set('trust proxy', hops);
  return hops;
}
