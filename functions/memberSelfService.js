/**
 * `memberSelfService` — check-in, check-out and status for a member's own link.
 *
 * ## Why a function
 *
 * The phone is not signed in. firestore.rules requires a staff account to write
 * attendance, so a member cannot write it directly. This callable is the only
 * writer for the member flow, and it authenticates the request with the link
 * token instead of a Firebase account.
 *
 * ## The token is the credential
 *
 * The token is 32 random bytes and is stored on `memberLinks/{gymId}__{memberId}`.
 * A request is accepted only when the stored token matches exactly and the link
 * was not revoked. The ids in the token are compared with the stored link and the
 * member document, so a token for member A can never open member B. Every
 * rejection is the same flat answer to avoid confirming which ids exist.
 *
 * ## One open session per member
 *
 * Check-in runs in a transaction on `attendanceSessions/{gymId}__{memberId}`,
 * the same pointer the staff client uses. Two phones tapping "Check in" at the
 * same time contend on one document, so exactly one attendance row is written.
 *
 * ## Expiry, derived the same way as the kiosk
 *
 * The kiosk blocks a member whose derived status is `expired`. This function
 * uses the SAME canonical derivation (periods + freezes through the projection
 * engine), not the stored `member.status` cache, so a renewed member is not
 * blocked by a stale flag and an expired member cannot get in through a link.
 */
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { firestore, serverTimestamp } from './projection/admin.js'
import { memberDisplayStatus } from './vendor/projection.mjs'
import {
  memberLinkDocId,
  memberLinkIsUsable,
  parseMemberLinkToken,
} from './vendor/memberLink.mjs'

const DEFAULT_TIMEZONE = 'Asia/Kolkata'
const ACTIONS = new Set(['status', 'checkIn', 'checkOut'])
const ALLOWED_KEYS = new Set(['token', 'action'])

function safeTimezone(value) {
  const zone = typeof value === 'string' ? value.trim() : ''
  if (!zone) return DEFAULT_TIMEZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return zone
  } catch {
    return DEFAULT_TIMEZONE
  }
}

/** `YYYY-MM-DD` for `date` in the gym's timezone. */
function gymDayKey(value, timezone) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTimezone(timezone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

function durationBetween(checkIn, checkOut) {
  const start = Date.parse(checkIn)
  const end = checkOut ? Date.parse(checkOut) : Date.now()
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  return Math.max(0, end - start)
}

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'invalid-request'
  if (Object.keys(data).some((key) => !ALLOWED_KEYS.has(key))) return 'invalid-request'
  if (typeof data.token !== 'string' || !data.token.trim()) return 'invalid-request'
  if (!ACTIONS.has(data.action)) return 'invalid-request'
  return null
}

async function readOpenSession(db, gymId, memberId) {
  const pointer = await db.doc(`attendanceSessions/${gymId}__${memberId}`).get()
  if (!pointer.exists) return { state: 'out', checkIn: null, durationMs: null }
  const attendanceId = pointer.data()?.attendanceId
  if (!attendanceId) return { state: 'out', checkIn: null, durationMs: null }
  const record = await db.doc(`attendance/${attendanceId}`).get()
  if (!record.exists) return { state: 'out', checkIn: null, durationMs: null }
  const entry = record.data() || {}
  if (String(entry.checkOut || '').trim()) {
    return { state: 'out', checkIn: null, durationMs: null }
  }
  const checkIn = entry.checkIn || entry.date || null
  return { state: 'in', checkIn, durationMs: durationBetween(checkIn, null) }
}

async function writeAudit(db, { action, memberId, memberName, details }) {
  try {
    await db.collection('auditLog').add({
      action,
      entity: 'attendance',
      entityId: memberId,
      actor: { name: memberName || 'Member', role: 'member' },
      details,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    // The attendance write already committed. A missing audit row must not turn
    // a successful check-in into an error the member sees.
    logger.warn('memberSelfService could not write the audit row', { memberId, error })
  }
}

/**
 * The handler, as a plain async function.
 *
 * No `onCall` wrapper here, so the emulator suite can test every branch without
 * standing up the Functions emulator. `memberSelfService` below is the adapter.
 */
export async function handleMemberSelfService({ db, data, now = new Date() } = {}) {
  const invalid = validate(data)
  if (invalid) return { ok: false, reason: invalid }

  const { token, action } = data
  const parsed = parseMemberLinkToken(token)
  if (!parsed) return { ok: false, reason: 'invalid-link' }

  const { gymId, memberId } = parsed
  const linkId = memberLinkDocId(gymId, memberId)
  if (!linkId) return { ok: false, reason: 'invalid-link' }

  const linkSnap = await db.doc(`memberLinks/${linkId}`).get()
  if (!linkSnap.exists) return { ok: false, reason: 'invalid-link' }
  const link = linkSnap.data() || {}
  if (!memberLinkIsUsable(link, token, { gymId, memberId })) {
    return { ok: false, reason: 'invalid-link' }
  }

  const memberSnap = await db.doc(`members/${memberId}`).get()
  if (!memberSnap.exists) return { ok: false, reason: 'invalid-link' }
  const member = memberSnap.data() || {}
  if (member.gymId !== gymId) return { ok: false, reason: 'invalid-link' }
  if (member.archivedAt) return { ok: false, reason: 'member-inactive' }

  const settingsSnap = await db.doc(`gyms/${gymId}/settings/app`).get()
  const settings = settingsSnap.exists ? settingsSnap.data() || {} : {}
  const timezone = settings.timezone

  // Same derivation as the kiosk: periods are the authority, so a stored status
  // field is never trusted for access.
  const [periodsSnap, freezesSnap] = await Promise.all([
    db.collection('memberships').where('memberId', '==', memberId).get(),
    db.collection('membershipFreezes').where('memberId', '==', memberId).get(),
  ])
  // Filter by gym IN MEMORY, not in the query: memberships rules do not prove
  // that `memberId` belongs to the writing gym, so another tenant can plant a
  // period with this member id. The kiosk only ever sees its own gym's rows, and
  // this check must not disagree with it. A second equality filter would need a
  // composite index that this project does not deploy.
  const membershipStatus = memberDisplayStatus({
    member: { ...member, id: memberId },
    memberships: periodsSnap.docs
      .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
      .filter((period) => period.gymId === gymId),
    freezes: freezesSnap.docs
      .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
      .filter((freeze) => freeze.gymId === gymId),
    timezone,
  })
  if (membershipStatus === 'expired') return { ok: false, reason: 'member-expired' }

  const base = {
    ok: true,
    memberName: member.name || '',
    memberNo: member.memberNo || '',
    gymName: settings.gymName || '',
    serverNow: now.toISOString(),
  }

  if (action === 'status') {
    return { ...base, ...(await readOpenSession(db, gymId, memberId)) }
  }

  if (action === 'checkIn') {
    const outcome = await db.runTransaction(async (tx) => {
      const sessionRef = db.doc(`attendanceSessions/${gymId}__${memberId}`)
      const pointer = await tx.get(sessionRef)

      if (pointer.exists) {
        const attendanceId = pointer.data()?.attendanceId
        if (attendanceId) {
          const existing = await tx.get(db.doc(`attendance/${attendanceId}`))
          if (existing.exists && !String(existing.data()?.checkOut || '').trim()) {
            // Already in the gym: report it, do not write a second row.
            return {
              already: true,
              attendanceId,
              checkIn: existing.data()?.checkIn || existing.data()?.date || null,
            }
          }
        }
      }

      const checkIn = now.toISOString()
      const checkInDay = gymDayKey(checkIn, timezone)
      const attendanceRef = db.collection('attendance').doc()
      tx.set(attendanceRef, {
        gymId,
        memberId,
        date: checkIn,
        checkIn,
        checkOut: '',
        checkInDay,
        source: 'self',
        createdAt: serverTimestamp(),
      })
      // Overwrites a stale pointer as part of the same write, so a crashed
      // checkout cannot lock the member out.
      tx.set(sessionRef, {
        gymId,
        memberId,
        attendanceId: attendanceRef.id,
        checkIn,
        checkInDay,
        source: 'self',
        createdAt: serverTimestamp(),
      })
      return { already: false, attendanceId: attendanceRef.id, checkIn }
    })

    if (!outcome.already) {
      await writeAudit(db, {
        action: 'create',
        memberId,
        memberName: member.name,
        details: { checkIn: true, attendanceId: outcome.attendanceId, source: 'self' },
      })
    }
    await touchLink(db, linkSnap.ref, now)

    return {
      ...base,
      state: 'in',
      checkIn: outcome.checkIn,
      durationMs: durationBetween(outcome.checkIn, null),
    }
  }

  // checkOut
  const outcome = await db.runTransaction(async (tx) => {
    const sessionRef = db.doc(`attendanceSessions/${gymId}__${memberId}`)
    const pointer = await tx.get(sessionRef)
    if (!pointer.exists) return { changed: false, checkIn: null, durationMs: null }

    const attendanceId = pointer.data()?.attendanceId
    if (!attendanceId) {
      tx.delete(sessionRef)
      return { changed: false, checkIn: null, durationMs: null }
    }

    const recordRef = db.doc(`attendance/${attendanceId}`)
    const record = await tx.get(recordRef)
    if (!record.exists) {
      tx.delete(sessionRef)
      return { changed: false, checkIn: null, durationMs: null }
    }

    const entry = record.data() || {}
    if (String(entry.checkOut || '').trim()) {
      tx.delete(sessionRef)
      return { changed: false, checkIn: null, durationMs: null }
    }

    const checkOut = now.toISOString()
    const checkOutDay = gymDayKey(checkOut, timezone)
    tx.update(recordRef, { checkOut, checkOutDay, checkOutSource: 'self' })
    // Deleting the pointer in the same transaction is what allows a second
    // session later and what stops a half-applied checkout from locking the
    // member out.
    tx.delete(sessionRef)
    return {
      changed: true,
      attendanceId,
      checkIn: entry.checkIn || entry.date || null,
      checkOut,
      durationMs: durationBetween(entry.checkIn || entry.date, checkOut),
    }
  })

  if (outcome.changed) {
    await writeAudit(db, {
      action: 'update',
      memberId,
      memberName: member.name,
      details: {
        checkOut: true,
        attendanceId: outcome.attendanceId,
        source: 'self',
      },
    })
  }
  await touchLink(db, linkSnap.ref, now)

  return { ...base, state: 'out', checkIn: null, durationMs: outcome.durationMs }
}

/** Best-effort "link was used" stamp for the owner's records. */
async function touchLink(db, ref, now) {
  try {
    await ref.update({ lastUsedAt: now.toISOString() })
  } catch (error) {
    logger.warn('memberSelfService could not stamp the link', { error })
  }
}

export const memberSelfService = onCall({ region: 'asia-south1' }, async (request) => {
  try {
    const result = await handleMemberSelfService({
      db: firestore(),
      data: request.data,
    })
    if (!result.ok) {
      const code =
        result.reason === 'invalid-request'
          ? 'invalid-argument'
          : result.reason === 'member-inactive' || result.reason === 'member-expired'
            ? 'failed-precondition'
            : 'permission-denied'
      throw new HttpsError(code, result.reason)
    }
    return result
  } catch (error) {
    if (error instanceof HttpsError) throw error
    logger.error('memberSelfService failed', { error })
    throw new HttpsError('internal', 'self check-in failed')
  }
})
