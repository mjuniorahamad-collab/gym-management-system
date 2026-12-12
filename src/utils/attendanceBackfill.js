/**
 * Plan the `attendanceSessions` pointers a one-time backfill should create.
 *
 * The scheduled auto check-out reads open visits through their session pointer.
 * Visits written before pointers existed have no pointer, so the sweep cannot
 * see them. This planner turns those legacy rows into the same pointer shape the
 * check-in flow writes, without touching the attendance record itself.
 *
 * Rules:
 *   * only open rows are considered;
 *   * one pointer per gym + member, pointing at the NEWEST open visit, because
 *     a pointer represents the session that is currently open;
 *   * an existing pointer is never replaced — it belongs to a live session;
 *   * the day comes from `attendanceDay`, so a legacy row without `checkInDay`
 *     is bucketed by the gym's calendar, exactly as the sweep will read it.
 *
 * Pure: no Firebase import, so both the CLI and the unit tests can use it.
 */
import { attendanceDay, isOpenSession } from './attendance.js'
import { resolveGymTimezone, toDate } from './gymTime.js'

export const ATTENDANCE_SESSIONS_COLLECTION = 'attendanceSessions'
export const BACKFILL_SOURCE = 'backfill'

/** Pointer id, matching `services/attendanceSessions.js`. */
export function attendanceSessionId(gymId, memberId) {
  const gym = typeof gymId === 'string' ? gymId.trim() : ''
  const member = typeof memberId === 'string' ? memberId.trim() : ''
  if (!gym || !member) return ''
  return `${gym}__${member}`
}

/**
 * @param {object} input
 * @param {Array<object>} input.entries attendance rows, each with its document `id`
 * @param {Set<string>|Array<string>} input.existingPointerIds pointers that already exist
 * @param {Record<string, string>} input.timezoneByGym gym id → timezone, for rows without a day
 * @returns {{planned: Array<object>, skipped: object}}
 */
export function planAttendanceSessionBackfill({
  entries = [],
  existingPointerIds = new Set(),
  timezoneByGym = {},
} = {}) {
  const existing =
    existingPointerIds instanceof Set ? existingPointerIds : new Set(existingPointerIds || [])
  const skipped = {
    closed: 0,
    noId: 0,
    noGym: 0,
    noMember: 0,
    noInstant: 0,
    existing: 0,
    duplicates: 0,
  }
  const newest = new Map()

  for (const entry of entries || []) {
    if (!isOpenSession(entry)) {
      skipped.closed += 1
      continue
    }
    if (!entry?.id) {
      skipped.noId += 1
      continue
    }
    if (!entry.gymId) {
      skipped.noGym += 1
      continue
    }
    const pointerId = attendanceSessionId(entry.gymId, entry.memberId)
    if (!pointerId) {
      skipped.noMember += 1
      continue
    }
    const checkIn = toDate(entry.checkIn || entry.date)
    if (!checkIn) {
      skipped.noInstant += 1
      continue
    }
    const current = newest.get(pointerId)
    if (current) skipped.duplicates += 1
    if (!current || checkIn.getTime() > current.checkIn.getTime()) {
      newest.set(pointerId, { entry, checkIn, pointerId })
    }
  }

  const planned = []
  for (const { entry, checkIn, pointerId } of newest.values()) {
    if (existing.has(pointerId)) {
      skipped.existing += 1
      continue
    }
    const timezone = resolveGymTimezone(timezoneByGym[entry.gymId])
    const checkInDay = attendanceDay(entry, timezone)
    if (!checkInDay) {
      skipped.noInstant += 1
      continue
    }
    planned.push({
      path: `${ATTENDANCE_SESSIONS_COLLECTION}/${pointerId}`,
      id: pointerId,
      gymId: entry.gymId,
      memberId: entry.memberId,
      attendanceId: entry.id,
      checkIn: checkIn.toISOString(),
      checkInDay,
      source: BACKFILL_SOURCE,
    })
  }

  planned.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return { planned, skipped }
}
