/**
 * Pure attendance helpers.
 *
 * Kept out of `services/attendanceSessions.js` so UI code can use them without
 * importing anything that touches Firebase, and so they can be unit-tested
 * without mocking the SDK.
 */

import { gymDateTimeUtc, gymDayKey, resolveGymTimezone, toDate } from './gymTime.js'

/** Applied when a gym has not chosen a closing time yet. */
export const DEFAULT_CLOSING_TIME = '23:59'

/** Check-out source recorded when the system closes a forgotten session. */
export const AUTO_CHECK_OUT = 'auto'

/**
 * The gym-local day an attendance record belongs to.
 *
 * Prefers the stored `checkInDay`, falling back to deriving it from the instant
 * so records written before the timezone field existed are still bucketed by the
 * gym's calendar rather than the reader's device.
 *
 * Deriving is also what keeps a legacy row honest: its `date` was stamped by
 * whichever device checked the member in, so bucketing by that instant in the
 * gym's zone is the only reading available.
 */
export function attendanceDay(entry, timezone) {
  if (!entry) return ''
  if (entry.checkInDay) return String(entry.checkInDay).slice(0, 10)
  return gymDayKey(entry.checkIn || entry.date, resolveGymTimezone(timezone))
}

/**
 * True when the record is still open.
 *
 * An empty or whitespace-only `checkOut` counts as open. That is not a stylistic
 * choice: these records are written by the app, but the mock/demo store and any
 * manual console edit can leave `checkOut` as `''`, and treating that as closed
 * would hide a member who is physically still in the gym from the duplicate
 * guard and from the "currently checked in" count.
 */
export function isOpenSession(entry) {
  return Boolean(entry) && !String(entry.checkOut || '').trim()
}

/** Accepts `23:59`, `9:05` or `09:05`; returns a valid `HH:MM` or the default. */
export function normalizeClosingTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim())
  if (!match) return DEFAULT_CLOSING_TIME
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return DEFAULT_CLOSING_TIME
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * How long the member spent in the gym, in milliseconds.
 *
 * An open session is measured up to `now`, so the front desk can see a live
 * "In gym" time. A missing or unreadable check-in returns null rather than 0,
 * which would read as a visit that lasted no time at all.
 */
export function sessionDurationMs(entry, now = new Date()) {
  if (!entry) return null
  const start = toDate(entry.checkIn || entry.date)
  if (!start) return null
  const end = entry.checkOut ? toDate(entry.checkOut) : toDate(now)
  if (!end) return null
  // A clock skew or a hand-edited row can produce a negative span. Clamp it:
  // "-3h" is never useful, and "0m" is the honest floor.
  return Math.max(0, end.getTime() - start.getTime())
}

/** "45m", "1h 25m", "2h". A sub-minute visit still reads as "<1m". */
export function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const totalMinutes = Math.floor(Math.max(0, ms) / 60000)
  if (totalMinutes < 1) return '<1m'
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/**
 * The instant a session should be closed automatically: the gym's closing time
 * on the day the member checked in.
 *
 * Using the check-in day (not today) is deliberate. A session left open on
 * Monday is closed at Monday's closing time, so the visit is not stretched into
 * a 36-hour stay on Tuesday.
 */
export function closingInstantForEntry(entry, closingTime, timezone) {
  const day = attendanceDay(entry, timezone)
  if (!day) return null
  return gymDateTimeUtc(day, normalizeClosingTime(closingTime), timezone)
}

/**
 * Open sessions whose closing time has already passed.
 *
 * Returns `{ entry, checkOut }` pairs so a caller can close each one at the
 * exact instant the gym closed, instead of at the moment the sweep happens to
 * run. That distinction is what keeps the reported visit length stable.
 */
export function planAutoCheckouts(entries, { closingTime, timezone, now = new Date() } = {}) {
  const current = toDate(now)
  if (!current) return []
  const planned = []
  for (const entry of entries || []) {
    if (!isOpenSession(entry)) continue
    const checkOut = closingInstantForEntry(entry, closingTime, timezone)
    if (!checkOut) continue
    if (new Date(checkOut).getTime() > current.getTime()) continue
    planned.push({ entry, checkOut })
  }
  return planned
}

/** Short label for where a check-in or check-out came from. */
export function attendanceSourceLabel(source) {
  switch (source) {
    case 'qr':
      return 'QR'
    case 'kiosk':
      return 'Kiosk'
    case 'self':
      return 'Self'
    case 'auto':
      return 'Auto'
    default:
      return 'Manual'
  }
}
