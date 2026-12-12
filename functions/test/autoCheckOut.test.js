/**
 * `autoCheckOutForgottenVisits` — the scheduled sweep.
 *
 * What matters here:
 *   * the visit ends at the gym's CLOSING instant, not when the job ran;
 *   * the gym's own closing time and timezone decide, not the server's clock;
 *   * a visit before closing is untouched;
 *   * a checkout that landed first is never overwritten;
 *   * a stale pointer is removed without touching the closed record;
 *   * a second run closes nothing.
 *
 * Own id namespace; this file shares the single Firestore emulator with the
 * other function suites but cleans only `pw-a-` documents.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { autoCheckOutForgottenVisits, runAutoCheckOutSweep } from '../autoCheckOut.js'
import {
  assertEmulatorReachable,
  db,
  seedGym,
  seedMember,
  suite,
} from './helpers.js'

const S = suite('pw-a-')
const { uid, gymA: GYM_A, gymB: GYM_B } = S
const GYM_C = `${S.prefix}gym-c`
const GYM_IDS = [GYM_A, GYM_B, GYM_C]

const NOW = new Date('2026-06-15T12:00:00.000Z')

async function wipe() {
  for (const name of ['attendance', 'attendanceSessions', 'members', 'gyms', 'auditLog']) {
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
  for (const gymId of GYM_IDS) {
    await db.doc(`gyms/${gymId}/settings/app`).delete()
  }
}

/** A gym with a chosen closing time; `closingTime` omitted leaves the default. */
async function seedGymWith(gymId, { timezone = 'UTC', closingTime } = {}) {
  await seedGym(gymId, { timezone })
  if (closingTime !== undefined) {
    await db
      .doc(`gyms/${gymId}/settings/app`)
      .set({ gymId, timezone, closingTime }, { merge: true })
  }
}

async function seedSession({
  gymId = GYM_A,
  memberId,
  attendanceId,
  checkIn,
  checkInDay,
  checkOut = '',
  pointer = true,
}) {
  await seedMember(memberId, gymId)
  await db.doc(`attendance/${attendanceId}`).set({
    gymId,
    memberId,
    date: checkIn,
    checkIn,
    checkInDay,
    checkOut,
    source: 'kiosk',
  })
  if (pointer) {
    await db.doc(`attendanceSessions/${gymId}__${memberId}`).set({
      gymId,
      memberId,
      attendanceId,
      checkIn,
      checkInDay,
      source: 'kiosk',
    })
  }
  return { memberId, attendanceId }
}

async function readAttendance(attendanceId) {
  const snap = await db.doc(`attendance/${attendanceId}`).get()
  return snap.exists ? snap.data() : null
}

async function readPointer(gymId, memberId) {
  return db.doc(`attendanceSessions/${gymId}__${memberId}`).get()
}

async function auditRowsFor(memberId) {
  const snap = await db.collection('auditLog').get()
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.entityId === memberId)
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

describe('the closing instant', () => {
  it('closes at the gym closing time, not at the run time', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    const summary = await runAutoCheckOutSweep({ db, now: NOW })

    expect(summary.closed).toBe(1)
    const record = await readAttendance(session.attendanceId)
    expect(record.checkOut).toBe('2026-06-15T10:00:00.000Z')
    expect(record.checkOutSource).toBe('auto')
    expect(record.checkOutDay).toBe('2026-06-15')
    expect((await readPointer(GYM_A, session.memberId)).exists).toBe(false)
  })

  it('uses the gym timezone, not UTC', async () => {
    // 10:00 in Asia/Kolkata is 04:30 UTC.
    await seedGymWith(GYM_A, { timezone: 'Asia/Kolkata', closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T02:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(1)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe(
      '2026-06-15T04:30:00.000Z'
    )
  })

  it('falls back to 23:59 when the gym has no closing time', async () => {
    await seedGymWith(GYM_A, { timezone: 'UTC' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T22:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    const summary = await runAutoCheckOutSweep({
      db,
      now: new Date('2026-06-16T00:30:00.000Z'),
    })

    expect(summary.closed).toBe(1)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe(
      '2026-06-15T23:59:00.000Z'
    )
  })
})

describe('what the sweep leaves alone', () => {
  it('does nothing before the gym closing time', async () => {
    await seedGymWith(GYM_B, { closingTime: '23:59' })
    const session = await seedSession({
      gymId: GYM_B,
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T11:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(0)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe('')
    expect((await readPointer(GYM_B, session.memberId)).exists).toBe(true)
  })

  it('closes only the gym whose closing time passed', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    await seedGymWith(GYM_B, { closingTime: '23:59' })
    const due = await seedSession({
      gymId: GYM_A,
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
    })
    const notDue = await seedSession({
      gymId: GYM_B,
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T11:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    const summary = await runAutoCheckOutSweep({ db, now: NOW })

    expect(summary.closed).toBe(1)
    expect((await readAttendance(due.attendanceId)).checkOutSource).toBe('auto')
    expect((await readAttendance(notDue.attendanceId)).checkOut).toBe('')
  })

  it('never overwrites a checkout that already landed', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
      checkOut: '2026-06-15T09:15:00.000Z',
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(0)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe(
      '2026-06-15T09:15:00.000Z'
    )
    // The stale pointer is cleaned up so it cannot keep blocking check-in.
    expect((await readPointer(GYM_A, session.memberId)).exists).toBe(false)
  })

  it('does not touch a legacy open visit that has no pointer', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
      pointer: false,
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(0)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe('')
  })

  it('is idempotent', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(1)
    const first = (await readAttendance(session.attendanceId)).checkOut
    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(0)
    expect((await readAttendance(session.attendanceId)).checkOut).toBe(first)
    expect(await auditRowsFor(session.memberId)).toHaveLength(1)
  })
})

describe('several forgotten visits', () => {
  it('closes every due visit in one gym', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const first = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T07:00:00.000Z',
      checkInDay: '2026-06-15',
    })
    const second = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T09:30:00.000Z',
      checkInDay: '2026-06-15',
    })

    expect((await runAutoCheckOutSweep({ db, now: NOW })).closed).toBe(2)
    for (const session of [first, second]) {
      expect((await readAttendance(session.attendanceId)).checkOut).toBe(
        '2026-06-15T10:00:00.000Z'
      )
      expect((await readPointer(GYM_A, session.memberId)).exists).toBe(false)
    }
  })

  it('writes one audit row per closed visit with the system actor', async () => {
    await seedGymWith(GYM_A, { closingTime: '10:00' })
    const session = await seedSession({
      memberId: uid('member'),
      attendanceId: uid('att'),
      checkIn: '2026-06-15T08:00:00.000Z',
      checkInDay: '2026-06-15',
    })

    await runAutoCheckOutSweep({ db, now: NOW })

    const rows = await auditRowsFor(session.memberId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'update',
      entity: 'attendance',
      entityId: session.memberId,
      gymId: GYM_A,
      actor: { role: 'system' },
      details: { source: 'auto', attendanceId: session.attendanceId },
    })
  })
})

describe('the exported schedule', () => {
  it('is a scheduled function', () => {
    expect(typeof autoCheckOutForgottenVisits).toBe('function')
    expect(autoCheckOutForgottenVisits.__endpoint).toBeDefined()
    expect(autoCheckOutForgottenVisits.__endpoint.scheduleTrigger).toBeDefined()
  })
})
