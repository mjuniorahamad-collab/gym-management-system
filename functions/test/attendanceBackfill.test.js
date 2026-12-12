/**
 * `scripts/backfill-attendance-sessions.mjs` — the one-time pointer backfill.
 *
 * What matters here:
 *   * a dry run writes nothing;
 *   * a legacy open visit gets the pointer the scheduled sweep reads;
 *   * one pointer per member, aimed at the newest open visit;
 *   * an existing pointer is never replaced;
 *   * a legacy row without `checkInDay` gets the gym's calendar day;
 *   * a second run creates nothing;
 *   * after the backfill, the scheduled sweep closes the visit at closing time.
 *
 * Own id namespace; the runner is scoped to this file's gym so it cannot create
 * pointers for fixtures owned by another suite.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { runAttendanceSessionBackfill } from '../backfillAttendanceSessions.js'
import { runAutoCheckOutSweep } from '../autoCheckOut.js'
import { assertEmulatorReachable, db, seedGym, seedMember, suite } from './helpers.js'

const S = suite('pw-bf-')
const { uid, gymA: GYM } = S
const TIMEZONE = 'Asia/Kolkata'
const NOW = new Date('2026-06-15T17:00:00.000Z')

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
}

async function seedGymWithClosing(closingTime) {
  await seedGym(GYM, { timezone: TIMEZONE })
  await db
    .doc(`gyms/${GYM}/settings/app`)
    .set({ gymId: GYM, timezone: TIMEZONE, closingTime }, { merge: true })
}

/** A legacy open visit: no pointer document exists for it. */
async function seedLegacyVisit({
  memberId,
  attendanceId,
  checkIn = '2026-06-15T11:00:00.000Z',
  checkInDay = '2026-06-15',
  gymId = GYM,
}) {
  await seedMember(memberId, gymId)
  await db.doc(`attendance/${attendanceId}`).set({
    gymId,
    memberId,
    date: checkIn,
    checkIn,
    checkInDay,
    checkOut: '',
    source: 'kiosk',
  })
}

async function readAttendance(attendanceId) {
  const snap = await db.doc(`attendance/${attendanceId}`).get()
  return snap.exists ? snap.data() : null
}

async function readPointer(memberId) {
  return db.doc(`attendanceSessions/${GYM}__${memberId}`).get()
}

beforeEach(async () => {
  await assertEmulatorReachable()
  await wipe()
})

afterAll(async () => {
  await wipe()
})

describe('runAttendanceSessionBackfill', () => {
  it('writes nothing on a dry run', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    await seedLegacyVisit({ memberId, attendanceId: uid('att') })

    const result = await runAttendanceSessionBackfill({ db, dryRun: true, gym: GYM })

    expect(result.planned).toBe(1)
    expect(result.created).toBe(0)
    expect((await readPointer(memberId)).exists).toBe(false)
  })

  it('creates the pointer the sweep reads and points at the newest open visit', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    const older = uid('att')
    const newer = uid('att')
    await seedLegacyVisit({
      memberId,
      attendanceId: older,
      checkIn: '2026-06-14T11:00:00.000Z',
      checkInDay: '2026-06-14',
    })
    await seedLegacyVisit({
      memberId,
      attendanceId: newer,
      checkIn: '2026-06-15T11:00:00.000Z',
    })

    const result = await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })

    expect(result.created).toBe(1)
    const pointer = await readPointer(memberId)
    expect(pointer.exists).toBe(true)
    expect(pointer.data()).toMatchObject({
      gymId: GYM,
      memberId,
      attendanceId: newer,
      checkInDay: '2026-06-15',
      source: 'backfill',
    })
  })

  it('is idempotent: a second run creates nothing', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    await seedLegacyVisit({ memberId, attendanceId: uid('att') })

    await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })
    const second = await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })

    expect(second.created).toBe(0)
    expect(second.planned).toBe(0)
    expect(second.skipped.existing).toBe(1)
  })

  it('never replaces a pointer that already exists', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    const liveId = uid('att')
    await seedLegacyVisit({ memberId, attendanceId: uid('att') })
    await db.doc(`attendanceSessions/${GYM}__${memberId}`).set({
      gymId: GYM,
      memberId,
      attendanceId: liveId,
      checkIn: '2026-06-15T09:00:00.000Z',
      checkInDay: '2026-06-15',
      source: 'kiosk',
    })

    const result = await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })

    expect(result.created).toBe(0)
    expect(result.skipped.existing).toBe(1)
    expect((await readPointer(memberId)).data().attendanceId).toBe(liveId)
  })

  it('derives the gym-local day for a legacy row without checkInDay', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    const attendanceId = uid('att')
    // 18:30Z is 00:00 IST on the 16th.
    await seedLegacyVisit({
      memberId,
      attendanceId,
      checkIn: '2026-06-15T18:30:00.000Z',
      checkInDay: '',
    })

    await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })

    expect((await readPointer(memberId)).data().checkInDay).toBe('2026-06-16')
  })

  it('lets the scheduled sweep close the visit at the gym closing instant', async () => {
    await seedGymWithClosing('22:00')
    const memberId = uid('member')
    const attendanceId = uid('att')
    await seedLegacyVisit({ memberId, attendanceId })

    await runAttendanceSessionBackfill({ db, dryRun: false, gym: GYM })
    const summary = await runAutoCheckOutSweep({ db, now: NOW, gymId: GYM })

    expect(summary.closed).toBe(1)
    expect((await readAttendance(attendanceId)).checkOut).toBe('2026-06-15T16:30:00.000Z')
    expect((await readAttendance(attendanceId)).checkOutSource).toBe('auto')
    expect((await readPointer(memberId)).exists).toBe(false)

    const audit = await db.collection('auditLog').get()
    const rows = audit.docs
      .map((doc) => doc.data())
      .filter((row) => row.entityId === memberId && row.details?.source === 'auto')
    expect(rows).toHaveLength(1)
  })
})
