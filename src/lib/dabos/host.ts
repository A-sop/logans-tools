/** Hostname without port, lowercased. */
export function normalizeHost(host: string | null | undefined): string {
  if (!host) return '';
  return host.toLowerCase().split(':')[0] ?? '';
}

export function isDabosHost(host: string | null | undefined, hostname?: string): boolean {
  const h = normalizeHost(host ?? hostname);
  return h.startsWith('dabos.');
}

export function isDabosAppPath(pathname: string): boolean {
  return pathname === '/dabos' || pathname.startsWith('/dabos/');
}

export function isLogansToolsApexHost(hostname: string): boolean {
  const h = normalizeHost(hostname);
  return h === 'logans.tools' || h === 'www.logans.tools';
}

/** Charcoal daily read — founder operating surface (2026-12-12). */
export const DABOS_READ_PATH = '/dabos/read';

/** Map /dabos/... on apex to clean paths on the DABOS subdomain. */
export function dabosSubdomainPath(pathname: string): string {
  if (pathname === '/dabos') return '/';
  if (pathname.startsWith('/dabos/')) return pathname.slice('/dabos'.length) || '/';
  return pathname;
}

/**
 * DABOS host landing: `/` and `/dabos` open the charcoal daily read.
 * Other `/dabos/...` paths stay as they are. Clean host paths (`/open`)
 * still map under `/dabos`.
 */
export function dabosHostInternalPath(pathname: string): string {
  if (pathname === '/' || pathname === '/dabos') return DABOS_READ_PATH;
  if (!pathname.startsWith('/dabos')) {
    return `/dabos${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
  }
  return pathname;
}
