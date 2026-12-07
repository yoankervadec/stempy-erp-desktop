import { MAX_SERVER_INPUT } from '../shared/bridge'

/** Each customer's server is <code>.<this domain> (one server per customer). */
export const COMPANY_DOMAIN = 'lesconstructionssapete.com'

/** A company code is one DNS label: letters, digits and inner hyphens. */
const COMPANY_CODE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export type ResolvedAddress =
  { url: string; fromCode: boolean } | { failure: 'invalid' | 'insecure' }

/**
 * Whether a host is on this machine or the local network, where a server may
 * run without TLS (a dev server, a server in the office). Anywhere else, http://
 * would send the password in clear.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (host.startsWith('[')) {
    // IPv6: loopback, unique local (fc00::/7), link-local (fe80::/10).
    return host === '[::1]' || /^\[f[cd]/.test(host) || /^\[fe[89ab]/.test(host)
  }
  const ip = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    return (
      a === 127 ||
      a === 10 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 169 && b === 254)
    )
  }
  // A name without a dot is a machine on the local network (or localhost).
  return !host.includes('.') || host.endsWith('.local') || host.endsWith('.localhost')
}

/** An IPv6 address in brackets, or DNS labels (an IPv4 address is labels of digits). */
function isHostName(hostname: string): boolean {
  if (hostname.startsWith('[')) return true
  return hostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

/**
 * What the user typed, as a server's base address:
 * - a company code ("company-a") is https://company-a.lesconstructionssapete.com;
 * - anything else is an address, https:// unless it says otherwise; without a
 *   scheme, a local-network host gets http:// (a dev server on the LAN).
 * http:// is refused outside the local network.
 */
export function resolveServerInput(input: string): ResolvedAddress {
  const text = input.trim()
  if (!text || text.length > MAX_SERVER_INPUT) return { failure: 'invalid' }
  const lower = text.toLowerCase()
  if (COMPANY_CODE.test(lower) && lower !== 'localhost') {
    return { url: `https://${lower}.${COMPANY_DOMAIN}`, fromCode: true }
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
  let url: URL
  try {
    url = new URL(hasScheme ? text : `https://${text}`)
  } catch {
    return { failure: 'invalid' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { failure: 'invalid' }
  if (url.username || url.password || url.search || url.hash || !isHostName(url.hostname)) {
    return { failure: 'invalid' }
  }
  if (!hasScheme && isLocalHost(url.hostname)) url.protocol = 'http:'
  if (url.protocol === 'http:' && !isLocalHost(url.hostname)) return { failure: 'insecure' }
  // A server behind a path prefix keeps it; the trailing slash goes (paths start with /).
  const path = url.pathname.replace(/\/+$/, '')
  return { url: `${url.protocol}//${url.host}${path}`, fromCode: false }
}
