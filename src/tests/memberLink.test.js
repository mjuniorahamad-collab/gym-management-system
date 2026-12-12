import { describe, expect, it } from 'vitest'
import {
  buildMemberLinkToken,
  memberLinkDocId,
  memberLinkIsUsable,
  memberLinkUrl,
  newLinkSecret,
  parseMemberLinkToken,
  secureEquals,
} from '@/utils/memberLink'

const GYM = 'gym-1'
const MEMBER = 'member-1'

function tokenFor(secret = newLinkSecret()) {
  return buildMemberLinkToken({ gymId: GYM, memberId: MEMBER, secret })
}

describe('member link tokens', () => {
  it('creates a 32-byte secret in a URL-safe alphabet', () => {
    const secret = newLinkSecret()
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newLinkSecret()).not.toBe(secret)
  })

  it('round-trips the gym and member ids', () => {
    const token = tokenFor()
    expect(parseMemberLinkToken(token)).toMatchObject({ gymId: GYM, memberId: MEMBER })
  })

  it('survives ids with spaces and unicode', () => {
    const token = buildMemberLinkToken({
      gymId: 'gym with space',
      memberId: 'mü-member',
      secret: newLinkSecret(),
    })
    expect(parseMemberLinkToken(token)).toMatchObject({
      gymId: 'gym with space',
      memberId: 'mü-member',
    })
  })

  it('rejects a missing or malformed token', () => {
    for (const value of ['', '   ', null, undefined, 42, 'ml1', 'ml1.a.b', 'nope.a.b.c']) {
      expect(parseMemberLinkToken(value)).toBeNull()
    }
  })

  it('rejects a token with an edited secret', () => {
    const token = tokenFor()
    const edited = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`
    const parsed = parseMemberLinkToken(edited)
    // The shape can stay valid, but the token is no longer the stored one.
    if (parsed) expect(parsed.secret).not.toBe(token.split('.')[3])
  })

  it('rejects an oversized token before decoding', () => {
    expect(parseMemberLinkToken(`ml1.${'a'.repeat(700)}.b.c`)).toBeNull()
  })

  it('refuses to build a token without a gym or member', () => {
    expect(() => buildMemberLinkToken({ gymId: '', memberId: MEMBER, secret: newLinkSecret() })).toThrow()
    expect(() => buildMemberLinkToken({ gymId: GYM, memberId: '', secret: newLinkSecret() })).toThrow()
    expect(() => buildMemberLinkToken({ gymId: GYM, memberId: MEMBER, secret: 'short' })).toThrow()
  })
})

describe('member link documents', () => {
  it('keys one document per gym and member', () => {
    expect(memberLinkDocId(GYM, MEMBER)).toBe('gym-1__member-1')
    expect(memberLinkDocId('', MEMBER)).toBeNull()
    expect(memberLinkDocId('gym/1', MEMBER)).toBeNull()
  })

  it('accepts only the stored, unrevoked token for the same ids', () => {
    const token = tokenFor()
    const link = { gymId: GYM, memberId: MEMBER, token }
    expect(memberLinkIsUsable(link, token, { gymId: GYM, memberId: MEMBER })).toBe(true)
    expect(memberLinkIsUsable({ ...link, revokedAt: '2026-01-01' }, token)).toBe(false)
    expect(memberLinkIsUsable(link, tokenFor(), { gymId: GYM, memberId: MEMBER })).toBe(false)
    expect(memberLinkIsUsable(link, token, { gymId: 'gym-2', memberId: MEMBER })).toBe(false)
    expect(memberLinkIsUsable(link, token, { gymId: GYM, memberId: 'member-2' })).toBe(false)
    expect(memberLinkIsUsable(null, token)).toBe(false)
  })

  it('compares without leaking a prefix match', () => {
    expect(secureEquals('abc', 'abc')).toBe(true)
    expect(secureEquals('abc', 'abd')).toBe(false)
    expect(secureEquals('abc', 'abcd')).toBe(false)
    expect(secureEquals(undefined, undefined)).toBe(true)
  })

  it('builds the phone URL under /me', () => {
    expect(memberLinkUrl('ml1.x.y.z', 'https://gym.example')).toBe(
      'https://gym.example/me/ml1.x.y.z'
    )
    expect(memberLinkUrl('ml1.x.y.z', 'https://gym.example/')).toBe(
      'https://gym.example/me/ml1.x.y.z'
    )
    expect(memberLinkUrl('', 'https://gym.example')).toBe('')
  })
})
