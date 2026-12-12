/**
 * The one-time `attendanceSessions` backfill, without the CLI.
 *
 * Kept in `functions/` (and imported by `scripts/backfill-attendance-sessions.mjs`)
 * so the emulator suite can drive it: the CLI file starts with a shebang, which
 * the test transform cannot load.
 *
 * The sweep finds a forgotten visit through `attendanceSessions/{gymId}__{memberId}`.
 * Visits written before pointers existed have no pointer, so the sweep cannot
 * see them. This runner creates the missing pointer, pointing at the member's
 * NEWEST open visit, and never replaces a pointer that already exists — that one
 * belongs to a live session. The attendance record is not touched.
 */
import { FieldPath } from 'firebase-admin/firestore'
import {
  ATTENDANCE_SESSIONS_COLLECTION,
  planAttendanceSessionBackfill,
} from '../src/utils/attendanceBackfill.js'
import { isOpenSession } from '../src/utils/attendance.js'

const COLLECTION = 'attendance'
const PAGE_SIZE = 500

/**
 * Every attendance row, read in pages by document id.
 *
 * A full read is deliberate: legacy rows can be missing `checkOut` entirely,
 * and a `where('checkOut', '==', '')` query would not return them. Ordering by
 * document id needs no composite index and keeps memory bounded.
 */
async function readAttendance(db) {
  const rows = []
  let lastId = ''
  for (;;) {
    let query = db
      .collection(COLLECTION)
      .orderBy(FieldPath.documentId())
      .limit(PAGE_SIZE)
    if (lastId) query = query.startAfter(lastId)
    const snapshot = await query.get()
    if (snapshot.empty) break
    for (const doc of snapshot.docs) rows.push({ id: doc.id, ...doc.data() })
    lastId = snapshot.docs[snapshot.docs.length - 1].id
    if (snapshot.size < PAGE_SIZE) break
  }
  return rows
}

async function timezoneFor(db, gymId) {
  const snapshot = await db.doc(`gyms/${gymId}/settings/app`).get()
  return snapshot.exists ? snapshot.data()?.timezone : undefined
}

/**
 * Plan and optionally apply the backfill.
 *
 * @param {object} options
 * @param {object} options.db Admin Firestore handle
 * @param {boolean} [options.dryRun] default true — write nothing
 * @param {string} [options.gym] restrict to one gymId
 * @returns {Promise<object>} counts, skipped reasons, planned pointers, failures
 */
export async function runAttendanceSessionBackfill({ db, dryRun = true, gym = '' } = {}) {
  const allRows = await readAttendance(db)
  const scoped = gym ? allRows.filter((row) => row.gymId === gym) : allRows
  const openRows = scoped.filter((row) => isOpenSession(row))

  const pointerSnapshot = await db.collection(ATTENDANCE_SESSIONS_COLLECTION).get()
  const existingPointerIds = new Set(pointerSnapshot.docs.map((doc) => doc.id))

  const timezoneByGym = {}
  for (const gymId of new Set(openRows.map((row) => row.gymId).filter(Boolean))) {
    timezoneByGym[gymId] = await timezoneFor(db, gymId)
  }

  const { planned, skipped } = planAttendanceSessionBackfill({
    entries: openRows,
    existingPointerIds,
    timezoneByGym,
  })

  const result = {
    dryRun,
    gym: gym || null,
    examined: allRows.length,
    inScope: scoped.length,
    openVisits: openRows.length,
    planned: planned.length,
    created: 0,
    createdPaths: [],
    raced: 0,
    failures: [],
    skipped,
    pointers: planned,
  }
  if (dryRun) return result

  for (const pointer of planned) {
    const ref = db.doc(pointer.path)
    try {
      const created = await db.runTransaction(async (transaction) => {
        const current = await transaction.get(ref)
        if (current.exists) return false
        transaction.set(ref, {
          gymId: pointer.gymId,
          memberId: pointer.memberId,
          attendanceId: pointer.attendanceId,
          checkIn: pointer.checkIn,
          checkInDay: pointer.checkInDay,
          source: pointer.source,
          createdAt: new Date().toISOString(),
        })
        return true
      })
      if (created) {
        result.created += 1
        result.createdPaths.push(pointer.path)
      } else result.raced += 1
    } catch (err) {
      result.failures.push({ path: pointer.path, error: err?.message || String(err) })
    }
  }
  return result
}
