/**
 * `autoCheckOutForgottenVisits` — close visits left open past closing time.
 *
 * ## Why a scheduled job
 *
 * The Attendance page already sweeps open visits when a staff member opens it.
 * That covers the gym that starts the day by looking at attendance, but not the
 * one that never opens the page: a member who forgot to check out stays "in the
 * gym" for days, and every report keeps counting them as present.
 *
 * ## Why every 15 minutes, not at each closing time
 *
 * Each gym has its own closing time and timezone, and a schedule entry cannot be
 * created per gym at runtime. One frequent sweep reads each gym's settings and
 * decides for that gym. The visit is still stamped at the gym's closing instant
 * (`planAutoCheckouts`), not at the moment the job ran — so a 00:14 run records
 * yesterday's 23:59 close and the reported visit length does not grow.
 *
 * ## What the sweep reads
 *
 * `attendanceSessions/{gymId}__{memberId}` is the authoritative list of OPEN
 * visits. Reading it per gym is one equality query, so it needs no composite
 * index. A visit that predates the pointer (legacy data) is NOT found here; the
 * Attendance page's client sweep still closes those. Backfilling pointers for
 * legacy open visits is a separate migration and is deliberately not attempted
 * by this job.
 *
 * ## Safety
 *
 * Each close is a transaction that re-reads the pointer and the attendance
 * record, so a checkout that landed between the scan and the write is respected:
 * the job then only removes the stale pointer. It never overwrites a checkOut
 * that already exists, and a second run closes nothing.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { logger } from 'firebase-functions'
import { firestore } from './projection/admin.js'
import {
  AUTO_CHECK_OUT,
  DEFAULT_CLOSING_TIME,
  gymDayKey,
  planAutoCheckouts,
  resolveGymTimezone,
} from './vendor/projection.mjs'

/**
 * Close every pointer whose gym closing time has passed.
 *
 * Exported as a plain function so the emulator suite can drive it with a pinned
 * clock and a specific database handle. `gymId` narrows the sweep to one gym,
 * which the tests use to avoid touching other suites' fixtures.
 *
 * @returns {Promise<{gyms:number, scanned:number, closed:number, failed:number}>}
 */
export async function runAutoCheckOutSweep({ db, now = new Date(), gymId = '' } = {}) {
  const summary = { gyms: 0, scanned: 0, closed: 0, failed: 0 }
  let gymDocs
  if (gymId) {
    const gymDoc = await db.doc(`gyms/${gymId}`).get()
    gymDocs = gymDoc.exists ? [gymDoc] : []
  } else {
    const gyms = await db.collection('gyms').get()
    gymDocs = gyms.docs
  }
  summary.gyms = gymDocs.length

  for (const gymDoc of gymDocs) {
    const gymId = gymDoc.id
    try {
      const settingsSnap = await db.doc(`gyms/${gymId}/settings/app`).get()
      const settings = settingsSnap.exists ? settingsSnap.data() || {} : {}
      const closingTime = settings.closingTime || DEFAULT_CLOSING_TIME
      const timezone = resolveGymTimezone(settings.timezone)

      const pointersSnap = await db
        .collection('attendanceSessions')
        .where('gymId', '==', gymId)
        .get()
      const pointers = pointersSnap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }))
      summary.scanned += pointers.length

      const due = planAutoCheckouts(pointers, { closingTime, timezone, now })
      for (const { entry, checkOut } of due) {
        try {
          const outcome = await closeForgottenSession({
            db,
            gymId,
            pointer: entry,
            checkOut,
            timezone,
          })
          if (!outcome.closed) continue
          summary.closed += 1
          await writeAutoCheckOutAudit(db, { gymId, ...outcome })
        } catch (error) {
          summary.failed += 1
          logger.error('auto check-out failed for a session', {
            gymId,
            memberId: entry?.memberId,
            error,
          })
        }
      }
    } catch (error) {
      // One unreadable gym must not stop the sweep for every other gym.
      summary.failed += 1
      logger.error('auto check-out failed for a gym', { gymId, error })
    }
  }

  return summary
}

/**
 * Close one session and release its pointer in one transaction.
 *
 * `pointer.attendanceId` is compared with the current pointer before writing:
 * the visit may have been checked out and a new one started between the scan
 * and this transaction, and closing the wrong record would end a live visit.
 */
async function closeForgottenSession({ db, gymId, pointer, checkOut, timezone }) {
  const memberId = pointer?.memberId
  if (!memberId) return { closed: false }

  const sessionRef = db.doc(`attendanceSessions/${gymId}__${memberId}`)

  return db.runTransaction(async (tx) => {
    // Reads must all happen before the first write.
    const sessionSnap = await tx.get(sessionRef)
    if (!sessionSnap.exists) return { closed: false }

    const current = sessionSnap.data() || {}
    const attendanceId = current.attendanceId || pointer.attendanceId
    if (!attendanceId) {
      tx.delete(sessionRef)
      return { closed: false, stale: true }
    }
    if (
      pointer.attendanceId &&
      current.attendanceId &&
      pointer.attendanceId !== current.attendanceId
    ) {
      return { closed: false }
    }

    const recordRef = db.doc(`attendance/${attendanceId}`)
    const recordSnap = await tx.get(recordRef)
    if (!recordSnap.exists) {
      tx.delete(sessionRef)
      return { closed: false, stale: true }
    }

    const record = recordSnap.data() || {}
    if (String(record.checkOut || '').trim()) {
      tx.delete(sessionRef)
      return { closed: false, stale: true }
    }

    tx.update(recordRef, {
      checkOut,
      checkOutDay: gymDayKey(checkOut, timezone),
      checkOutSource: AUTO_CHECK_OUT,
    })
    tx.delete(sessionRef)
    return {
      closed: true,
      memberId,
      attendanceId,
      checkIn: record.checkIn || record.date || null,
    }
  })
}

async function writeAutoCheckOutAudit(db, { gymId, memberId, attendanceId, checkIn }) {
  try {
    await db.collection('auditLog').add({
      action: 'update',
      entity: 'attendance',
      entityId: memberId,
      gymId,
      actor: { name: 'Cloud Function', role: 'system' },
      details: {
        checkOut: true,
        attendanceId,
        source: AUTO_CHECK_OUT,
        checkIn: checkIn || null,
      },
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    // The visit is already closed. A missing audit row must not make the job
    // report a failure it could not undo.
    logger.warn('auto check-out could not write the audit row', { gymId, memberId, error })
  }
}

export const autoCheckOutForgottenVisits = onSchedule(
  {
    schedule: 'every 15 minutes',
    timeZone: 'UTC',
    memory: '256MiB',
    timeoutSeconds: 300,
  },
  async () => {
    const summary = await runAutoCheckOutSweep({ db: firestore() })
    logger.info('auto check-out sweep finished', summary)
    return summary
  }
)
