/**
 * `memberSelfService` — the member's own check-in/check-out.
 *
 * The callable is unauthenticated by design, so its whole security story is the
 * link token. These cases cover the token (missing, edited, revoked), the member
 * (missing, archived, moved to another gym), the transaction (one row for two
 * taps) and the write shape (source `self`, pointer released on checkout).
 *
 * Own id namespace: this file runs in its own worker against the shared
 * Firestore emulator.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { handleMemberSelfService, memberSelfService } from '../memberSelfService.js'
import { checkMemberLinkFreshness } from '../build.mjs'
import {
  buildMemberLinkToken,
  memberLinkDocId,
  newLinkSecret,
} from '../vendor/memberLink.mjs'
import {
  assertEmulatorReachable,
  db,
  realToday,
  seedGym,
  seedMember,
  seedPeriod,
  shiftDay,
  suite,
} from './helpers.js'

const S = suite('pw-s-')
const { uid, gymA: GYM_A, gymB: GYM_B } = S

async function wipe() {
  for (const name of ['attendance', 'attendanceSessions', 'memberLinks', 'auditLog', 'members', 'gyms']) {
    const snap = await db.collection(name).get()
    await Promise.all(
      snap.docs.map((docSnap) => {
        const data = docSnap.data() || {}
        const owned =
          docSnap.id.startsWith(S.prefix) || String(data.gymId || '').startsWith(S.prefix)
        return owned ? docSnap.ref.delete() : null
      })
    )
  }
  await db.doc(`gyms/${GYM_A}/settings/app`).delete()
  await db.doc(`gyms/${GYM_B}/settings/app`).delete()
}

async function scenario({ archived = false, memberGym = GYM_A } = {}) {
  await seedGym(GYM_A)
  await seedGym(GYM_B)
  await db
    .doc(`gyms/${GYM_A}/settings/app`)
    .set({ gymId: GYM_A, timezone: 'Asia/Kolkata', gymName: 'Gym A' })
  const memberId = uid('member')
  await seedMember(memberId, memberGym, {
    memberNo: 'MEM-1',
    ...(archived ? { archivedAt: '2026-01-01T00:00:00.000Z' } : {}),
  })
  const token = buildMemberLinkToken({ gymId: GYM_A, memberId, secret: newLinkSecret() })
  await db.doc(`memberLinks/${memberLinkDocId(GYM_A, memberId)}`).set({
    gymId: GYM_A,
    memberId,
    memberName: memberId,
    token,
  })
  return { memberId, token }
}

function call(data, now = new Date()) {
  return handleMemberSelfService({ db, data, now })
}

async function attendanceRows(memberId) {
  const snap = await db.collection('attendance').get()
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((row) => row.memberId === memberId)
}

beforeAll(async () => {
  await assertEmulatorReachable()
  await wipe()
})

afterEach(async () => {
  await wipe()
})

afterAll(async () => {
  await wipe()
})

describe('token access', () => {
  it('returns the status for a valid link', async () => {
    const { memberId, token } = await scenario()
    const result = await call({ token, action: 'status' })
    expect(result).toMatchObject({
      ok: true,
      memberName: memberId,
      memberNo: 'MEM-1',
      gymName: 'Gym A',
      state: 'out',
      checkIn: null,
    })
  })

  it('refuses a token that is not the stored one, and writes nothing', async () => {
    const { memberId, token } = await scenario()
    const edited = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`
    expect(await call({ token: edited, action: 'checkIn' })).toEqual({
      ok: false,
      reason: 'invalid-link',
    })
    expect(await attendanceRows(memberId)).toEqual([])
  })

  it('refuses a missing link and a revoked link', async () => {
    await seedGym(GYM_A)
    const memberId = uid('member')
    await seedMember(memberId, GYM_A)
    const token = buildMemberLinkToken({ gymId: GYM_A, memberId, secret: newLinkSecret() })
    expect((await call({ token, action: 'status' })).reason).toBe('invalid-link')

    await db.doc(`memberLinks/${memberLinkDocId(GYM_A, memberId)}`).set({
      gymId: GYM_A,
      memberId,
      token,
      revokedAt: '2026-01-01T00:00:00.000Z',
    })
    expect((await call({ token, action: 'checkIn' })).reason).toBe('invalid-link')
  })

  it('refuses a token for a member that belongs to another gym', async () => {
    const { token } = await scenario({ memberGym: GYM_B })
    expect(await call({ token, action: 'status' })).toEqual({
      ok: false,
      reason: 'invalid-link',
    })
  })

  it('refuses a missing member document with the same answer', async () => {
    await seedGym(GYM_A)
    const memberId = uid('ghost')
    const token = buildMemberLinkToken({ gymId: GYM_A, memberId, secret: newLinkSecret() })
    await db.doc(`memberLinks/${memberLinkDocId(GYM_A, memberId)}`).set({
      gymId: GYM_A,
      memberId,
      token,
    })
    expect((await call({ token, action: 'status' })).reason).toBe('invalid-link')
  })

  it('rejects malformed requests before touching the database', async () => {
    for (const data of [null, {}, { token: '' }]) {
      expect((await call(data)).reason).toBe('invalid-request')
    }
    // A non-empty but malformed token is a token problem, not a shape problem.
    expect((await call({ token: 'x', action: 'status' })).reason).toBe('invalid-link')
    const { token } = await scenario()
    expect((await call({ token, action: 'checkIn', memberId: 'other' })).reason).toBe(
      'invalid-request'
    )
    expect((await call({ token, action: 'deleteEverything' })).reason).toBe('invalid-request')
  })
})

describe('check-in and checkout', () => {
  it('checks the member in with the self source', async () => {
    const { memberId, token } = await scenario()
    const result = await call({ token, action: 'checkIn' })

    expect(result).toMatchObject({ ok: true, state: 'in' })
    expect(typeof result.durationMs).toBe('number')

    const rows = await attendanceRows(memberId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      gymId: GYM_A,
      memberId,
      checkOut: '',
      source: 'self',
      checkInDay: realToday(),
    })
    const pointer = await db.doc(`attendanceSessions/${GYM_A}__${memberId}`).get()
    expect(pointer.exists).toBe(true)
    expect(pointer.data().attendanceId).toBe(rows[0].id)
  })

  it('does not write a second row when the phone taps check-in twice', async () => {
    const { memberId, token } = await scenario()
    expect((await call({ token, action: 'checkIn' })).state).toBe('in')
    expect((await call({ token, action: 'checkIn' })).state).toBe('in')
    expect(await attendanceRows(memberId)).toHaveLength(1)
  })

  it('reports an open visit through status with a live duration', async () => {
    const { token } = await scenario()
    await call({ token, action: 'checkIn' })
    const status = await call({ token, action: 'status' })
    expect(status.state).toBe('in')
    expect(status.checkIn).toBeTruthy()
    expect(status.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('checks out with the self source, releases the pointer and reports the visit length', async () => {
    const { memberId, token } = await scenario()
    await call({ token, action: 'checkIn' })
    const checkOutTime = new Date(Date.now() + 30 * 60000)
    const result = await call({ token, action: 'checkOut' }, checkOutTime)

    expect(result.state).toBe('out')
    expect(result.durationMs).toBeGreaterThanOrEqual(30 * 60000)

    const rows = await attendanceRows(memberId)
    expect(rows[0].checkOut).toBeTruthy()
    expect(rows[0].checkOutSource).toBe('self')
    expect(rows[0].checkOutDay).toBe(realToday())

    const pointer = await db.doc(`attendanceSessions/${GYM_A}__${memberId}`).get()
    expect(pointer.exists).toBe(false)

    // A second checkout is harmless: no open session, no rewrite.
    expect((await call({ token, action: 'checkOut' })).state).toBe('out')
  })

  it('allows a second visit after a checkout', async () => {
    const { memberId, token } = await scenario()
    await call({ token, action: 'checkIn' })
    await call({ token, action: 'checkOut' })
    await call({ token, action: 'checkIn' })
    expect(await attendanceRows(memberId)).toHaveLength(2)
  })

  it('stamps the link with lastUsedAt', async () => {
    const { memberId, token } = await scenario()
    await call({ token, action: 'checkIn' })
    const link = await db.doc(`memberLinks/${memberLinkDocId(GYM_A, memberId)}`).get()
    expect(link.data().lastUsedAt).toBeTruthy()
  })
})

describe('membership expiry, same rule as the kiosk', () => {
  it('refuses an expired member and writes no attendance', async () => {
    const { memberId, token } = await scenario()
    await seedPeriod(uid('period'), GYM_A, memberId, {
      startDate: shiftDay(realToday(), -60),
      expiryDate: shiftDay(realToday(), -1),
    })

    expect(await call({ token, action: 'checkIn' })).toEqual({
      ok: false,
      reason: 'member-expired',
    })
    expect(await attendanceRows(memberId)).toEqual([])
  })

  it('ignores a period that another gym wrote against this member id', async () => {
    const { memberId, token } = await scenario()
    await seedPeriod(uid('period'), GYM_A, memberId, {
      startDate: shiftDay(realToday(), -10),
      expiryDate: shiftDay(realToday(), 20),
    })
    // Another tenant can write a period whose memberId points at this member.
    // It must not decide this gym's access.
    await seedPeriod(uid('foreign'), GYM_B, memberId, {
      startDate: shiftDay(realToday(), -60),
      expiryDate: shiftDay(realToday(), -1),
    })

    expect((await call({ token, action: 'checkIn' })).state).toBe('in')
  })

  it('allows a member whose period covers today', async () => {
    const { memberId, token } = await scenario()
    await seedPeriod(uid('period'), GYM_A, memberId, {
      startDate: shiftDay(realToday(), -10),
      expiryDate: shiftDay(realToday(), 20),
    })

    expect((await call({ token, action: 'checkIn' })).state).toBe('in')
    expect(await attendanceRows(memberId)).toHaveLength(1)
  })
})

describe('archived members', () => {
  it('refuses a member who has left and writes no attendance', async () => {
    const { memberId, token } = await scenario({ archived: true })
    expect(await call({ token, action: 'checkIn' })).toEqual({
      ok: false,
      reason: 'member-inactive',
    })
    expect(await attendanceRows(memberId)).toEqual([])
  })
})

describe('deployment helpers', () => {
  it('exports a callable endpoint', () => {
    expect(typeof memberSelfService).toBe('function')
    expect(memberSelfService.__endpoint).toBeDefined()
  })

  it('keeps the committed member-link bundle in step with src/utils', async () => {
    const freshness = await checkMemberLinkFreshness()
    expect(freshness.fresh, freshness.reason).toBe(true)
  })
})
