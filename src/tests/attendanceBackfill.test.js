import { describe, expect, it } from 'vitest'
import {
  attendanceSessionId,
  planAttendanceSessionBackfill,
} from '@/utils/attendanceBackfill'

const open = (overrides = {}) => ({
  id: 'att-1',
  gymId: 'gym-a',
  memberId: 'member-1',
  checkIn: '2026-06-15T11:00:00.000Z',
  checkInDay: '2026-06-15',
  checkOut: '',
  ...overrides,
})

describe('attendanceSessionId', () => {
  it('joins the gym and member, the shape the check-in flow writes', () => {
    expect(attendanceSessionId('gym-a', 'member-1')).toBe('gym-a__member-1')
  })

  it('returns empty when either side is missing', () => {
    expect(attendanceSessionId('', 'member-1')).toBe('')
    expect(attendanceSessionId('gym-a', '')).toBe('')
  })
})

describe('planAttendanceSessionBackfill', () => {
  it('plans a pointer for a legacy open visit', () => {
    const { planned, skipped } = planAttendanceSessionBackfill({ entries: [open()] })

    expect(skipped.existing).toBe(0)
    expect(planned).toEqual([
      {
        path: 'attendanceSessions/gym-a__member-1',
        id: 'gym-a__member-1',
        gymId: 'gym-a',
        memberId: 'member-1',
        attendanceId: 'att-1',
        checkIn: '2026-06-15T11:00:00.000Z',
        checkInDay: '2026-06-15',
        source: 'backfill',
      },
    ])
  })

  it('points at the newest open visit when a member has more than one', () => {
    const { planned, skipped } = planAttendanceSessionBackfill({
      entries: [
        open({ id: 'older', checkIn: '2026-06-14T11:00:00.000Z', checkInDay: '2026-06-14' }),
        open({ id: 'newer', checkIn: '2026-06-15T11:00:00.000Z' }),
        open({ id: 'oldest', checkIn: '2026-06-13T11:00:00.000Z', checkInDay: '2026-06-13' }),
      ],
    })

    expect(planned).toHaveLength(1)
    expect(planned[0].attendanceId).toBe('newer')
    expect(skipped.duplicates).toBe(2)
  })

  it('skips a member whose pointer already exists', () => {
    const { planned, skipped } = planAttendanceSessionBackfill({
      entries: [open()],
      existingPointerIds: new Set(['gym-a__member-1']),
    })

    expect(planned).toEqual([])
    expect(skipped.existing).toBe(1)
  })

  it('ignores closed rows', () => {
    const { planned, skipped } = planAttendanceSessionBackfill({
      entries: [open({ checkOut: '2026-06-15T12:00:00.000Z' })],
    })

    expect(planned).toEqual([])
    expect(skipped.closed).toBe(1)
  })

  it('ignores rows with no gym, no member, no id or no usable instant', () => {
    const { planned, skipped } = planAttendanceSessionBackfill({
      entries: [
        open({ id: 'no-gym', gymId: '' }),
        open({ id: 'no-member', memberId: '' }),
        open({ id: '' }),
        open({ id: 'bad-instant', checkIn: 'not-a-date', date: '', checkInDay: '' }),
      ],
    })

    expect(planned).toEqual([])
    expect(skipped).toMatchObject({ noGym: 1, noMember: 1, noId: 1, noInstant: 1 })
  })

  it('derives the day in the gym timezone when a legacy row has none', () => {
    // 18:30Z is 00:00 IST on the 11th, so a UTC slice would file it on the 10th.
    const { planned } = planAttendanceSessionBackfill({
      entries: [open({ checkIn: '2026-06-15T18:30:00.000Z', checkInDay: '' })],
      timezoneByGym: { 'gym-a': 'Asia/Kolkata' },
    })

    expect(planned[0].checkInDay).toBe('2026-06-16')
  })

  it('keeps a stored checkInDay even when it disagrees with the instant', () => {
    const { planned } = planAttendanceSessionBackfill({
      entries: [open({ checkIn: '2026-06-16T01:00:00.000Z', checkInDay: '2026-06-15' })],
      timezoneByGym: { 'gym-a': 'Asia/Kolkata' },
    })

    expect(planned[0].checkInDay).toBe('2026-06-15')
  })

  it('accepts Firestore Timestamp-like check-in values', () => {
    const { planned } = planAttendanceSessionBackfill({
      entries: [
        open({
          checkIn: { toDate: () => new Date('2026-06-15T11:00:00.000Z') },
          checkInDay: '',
        }),
      ],
    })

    expect(planned[0].checkIn).toBe('2026-06-15T11:00:00.000Z')
  })

  it('returns planned pointers in a stable order', () => {
    const { planned } = planAttendanceSessionBackfill({
      entries: [
        open({ id: 'b', memberId: 'member-b' }),
        open({ id: 'a', memberId: 'member-a' }),
      ],
    })

    expect(planned.map((row) => row.id)).toEqual([
      'gym-a__member-a',
      'gym-a__member-b',
    ])
  })
})
