/**
 * Member self check-in links.
 *
 * A link is the member's own credential: it lets the holder check ONE member in
 * and out from a phone without a staff login. The token is therefore long and
 * random, never derived from the member id, and it is revoked by deleting the
 * link document.
 *
 * ## Shape
 *
 *   ml1.<base64url(gymId)>.<base64url(memberId)>.<32 random bytes base64url>
 *
 * The gym and member ids are inside the token so the server can find the link
 * document with a single point read (`memberLinks/{gymId}__{memberId}`) instead
 * of a query. They are not secret; the last part is, and the stored link must
 * carry exactly this token.
 *
 * This module is bundled into the Cloud Function (see functions/build.mjs), so
 * the client and the server parse the same format from one source. Keep it free
 * of Firebase and browser-only imports at module scope.
 */

export const MEMBER_LINK_PREFIX = 'ml1'

/** Longest token accepted. Real tokens are under 120 characters. */
export const MEMBER_LINK_MAX_LENGTH = 600

const TOKEN_RE = /^[A-Za-z0-9_-]+$/
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/

function bytesToBase64Url(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(value) {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function encodePart(value) {
  return bytesToBase64Url(new TextEncoder().encode(String(value)))
}

function decodePart(value) {
  try {
    return new TextDecoder().decode(base64UrlToBytes(value))
  } catch {
    return null
  }
}

/** 32 random bytes as base64url. The only secret part of a link. */
export function newLinkSecret() {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  return bytesToBase64Url(bytes)
}

export function buildMemberLinkToken({ gymId, memberId, secret }) {
  const gym = String(gymId || '').trim()
  const member = String(memberId || '').trim()
  const tail = String(secret || '').trim()
  if (!gym || !member || gym.includes('/') || member.includes('/')) {
    throw new Error('A gym and a member are required to build a link')
  }
  if (!SECRET_RE.test(tail)) throw new Error('The link secret is not valid')
  return `${MEMBER_LINK_PREFIX}.${encodePart(gym)}.${encodePart(member)}.${tail}`
}

/**
 * Parse a token. Returns null for anything that is not one of our tokens,
 * including a token whose secret was edited or truncated.
 */
export function parseMemberLinkToken(token) {
  const value = typeof token === 'string' ? token.trim() : ''
  if (!value || value.length > MEMBER_LINK_MAX_LENGTH) return null
  const parts = value.split('.')
  if (parts.length !== 4 || parts[0] !== MEMBER_LINK_PREFIX) return null
  if (!TOKEN_RE.test(parts[1]) || !TOKEN_RE.test(parts[2])) return null
  if (!SECRET_RE.test(parts[3])) return null

  const gymId = decodePart(parts[1])
  const memberId = decodePart(parts[2])
  if (!gymId || !memberId) return null
  if (gymId.length > 200 || memberId.length > 200) return null
  if (gymId.includes('/') || memberId.includes('/')) return null

  return { gymId, memberId, secret: parts[3] }
}

/** Deterministic document id for one member's link: `{gymId}__{memberId}`. */
export function memberLinkDocId(gymId, memberId) {
  const gym = String(gymId || '').trim()
  const member = String(memberId || '').trim()
  if (!gym || !member || gym.includes('/') || member.includes('/')) return null
  return `${gym}__${member}`
}

/** Length-independent comparison, so a bad token cannot be guessed byte by byte. */
export function secureEquals(a, b) {
  const left = String(a ?? '')
  const right = String(b ?? '')
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  return diff === 0
}

/**
 * True when `token` is the token stored on `link` and the link was not revoked.
 *
 * The ids are checked too: a token for member A must never open member B's
 * link, even if both documents somehow held the same string.
 */
export function memberLinkIsUsable(link, token, { gymId, memberId } = {}) {
  if (!link || !link.token) return false
  if (link.revokedAt) return false
  if (gymId && link.gymId !== gymId) return false
  if (memberId && link.memberId !== memberId) return false
  return secureEquals(link.token, token)
}

/** The URL a member opens on their phone. */
export function memberLinkUrl(token, origin) {
  const base =
    origin || (typeof window !== 'undefined' ? window.location.origin : '')
  const clean = String(token || '').trim()
  if (!base || !clean) return ''
  return `${base.replace(/\/+$/, '')}/me/${encodeURIComponent(clean)}`
}
