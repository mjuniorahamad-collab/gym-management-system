/**
 * Member self check-in / check-out from a personal link.
 *
 * The phone is not signed in and cannot write attendance: firestore.rules
 * requires staff for that. So every action goes through the `memberSelfService`
 * Cloud Function, which verifies the token and performs the write with the
 * Admin SDK. The service below is only the client in front of that callable.
 *
 * Demo mode has no functions, so it mirrors the same behaviour on the mock
 * store. That keeps the whole flow checkable offline without weakening the
 * production path.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import { isFirebaseConfigured } from '@/firebase'
import { CALLABLES_ENABLED, FUNCTIONS_REGION } from './functionsConfig'
import {
  memberLinkDocId,
  memberLinkIsUsable,
  parseMemberLinkToken,
} from '@/utils/memberLink'
import { mockAdd, mockGet, mockList, mockUpdate } from './mockStore'
import { isArchived } from '@/utils/memberArchive'
import { memberDisplayStatus } from '@/utils/memberStatus'
import { gymDayKey } from '@/utils/gymTime'
import { isOpenSession, sessionDurationMs } from '@/utils/attendance'

const TIMEZONE = 'Asia/Kolkata'

export class MemberLinkError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'MemberLinkError'
    this.code = code
  }
}

function resultForMember(member) {
  return {
    ok: true,
    memberName: member.name || '',
    memberNo: member.memberNo || '',
    gymName: '',
    serverNow: new Date().toISOString(),
  }
}

function statusOfOpenEntry(entry) {
  if (!entry) return { state: 'out', checkIn: null, durationMs: null }
  return {
    state: 'in',
    checkIn: entry.checkIn || entry.date || null,
    durationMs: sessionDurationMs(entry, new Date()),
  }
}

/** Demo-mode twin of the callable. Same request, same response shape. */
export async function mockSelfService({ token, action }) {
  const parsed = parseMemberLinkToken(token)
  if (!parsed) throw new MemberLinkError('invalid-link', 'This link is not valid')

  const docId = memberLinkDocId(parsed.gymId, parsed.memberId)
  const link = docId ? mockGet('memberLinks', docId) : null
  if (!link || !memberLinkIsUsable(link, token, parsed)) {
    throw new MemberLinkError('invalid-link', 'This link is not valid')
  }

  const member = mockGet('members', parsed.memberId)
  if (!member) throw new MemberLinkError('invalid-link', 'This link is not valid')
  if (isArchived(member)) {
    throw new MemberLinkError('member-inactive', 'This membership is not active')
  }

  // Same expiry rule as the kiosk, so demo mode does not grant access that the
  // real function would refuse.
  const membershipStatus = memberDisplayStatus({
    member,
    memberships: mockList('memberships'),
    freezes: mockList('membershipFreezes'),
    timezone: TIMEZONE,
  })
  if (membershipStatus === 'expired') {
    throw new MemberLinkError('member-expired', 'This membership has expired')
  }

  const open = mockList('attendance').find(
    (row) => row.memberId === parsed.memberId && isOpenSession(row)
  )
  const base = resultForMember(member)

  if (action === 'status') {
    return { ...base, ...statusOfOpenEntry(open) }
  }

  if (action === 'checkIn') {
    if (open) return { ...base, ...statusOfOpenEntry(open) }
    const now = new Date()
    const checkIn = now.toISOString()
    mockAdd('attendance', {
      memberId: parsed.memberId,
      gymId: parsed.gymId,
      date: checkIn,
      checkIn,
      checkOut: '',
      checkInDay: gymDayKey(checkIn, TIMEZONE),
      source: 'self',
    })
    return {
      ...base,
      state: 'in',
      checkIn,
      durationMs: 0,
    }
  }

  if (action === 'checkOut') {
    if (!open) return { ...base, state: 'out', checkIn: null, durationMs: null }
    const checkOut = new Date().toISOString()
    mockUpdate('attendance', open.id, {
      checkOut,
      checkOutDay: gymDayKey(checkOut, TIMEZONE),
      checkOutSource: 'self',
    })
    return {
      ...base,
      state: 'out',
      checkIn: open.checkIn || open.date || null,
      durationMs: sessionDurationMs({ ...open, checkOut }, new Date()),
    }
  }

  throw new MemberLinkError('invalid-link', 'Unknown action')
}

async function callSelfService(action, token) {
  if (!isFirebaseConfigured) return mockSelfService({ token, action })
  if (!CALLABLES_ENABLED) {
    throw new MemberLinkError(
      'not-enabled',
      'Self check-in is not switched on for this gym yet'
    )
  }

  const callable = httpsCallable(
    getFunctions(undefined, FUNCTIONS_REGION),
    'memberSelfService'
  )

  try {
    const { data } = await callable({ token, action })
    return data
  } catch (error) {
    // Callable errors arrive as `functions/<code>`.
    const code = String(error?.code || '').split('/').pop()
    if (code === 'failed-precondition') {
      const reason = String(error?.message || '')
      if (reason.includes('member-expired')) {
        throw new MemberLinkError('member-expired', 'This membership has expired')
      }
      throw new MemberLinkError('member-inactive', 'This membership is not active')
    }
    if (code === 'permission-denied' || code === 'invalid-argument') {
      throw new MemberLinkError('invalid-link', 'This link is not valid')
    }
    throw new MemberLinkError(
      'unavailable',
      error?.message || 'Could not reach the gym'
    )
  }
}

export function fetchMemberSelfStatus(token) {
  return callSelfService('status', token)
}

export function memberSelfCheckIn(token) {
  return callSelfService('checkIn', token)
}

export function memberSelfCheckOut(token) {
  return callSelfService('checkOut', token)
}
