import { describe, expect, it } from 'vitest'
import {
  attendanceDay,
  attendanceSourceLabel,
  closingInstantForEntry,
  formatDuration,
  isOpenSession,
  normalizeClosingTime,
  planAutoCheckouts,
  sessionDurationMs,
} from '@/utils/attendance'

describe('attendanceDay', () => {
  it('prefers the stored checkInDay', () => {
    // The stored value wins even when it disagrees with the instant, because it
    // is what was written at check-in time in the gym's zone.
    expect(attendanceDay({ checkInDay: '2026-03-10', checkIn: '2026-03-11T00:00:00Z' }, 'Asia/Kolkata')).toBe(
      '2026-03-10'
    )
  })

  it('truncates a full timestamp stored in checkInDay', () => {
    expect(attendanceDay({ checkInDay: '2026-03-10T00:00:00.000Z' }, 'Asia/Kolkata')).toBe('2026-03-10')
  })

  it('derives the day from checkIn for legacy rows with no checkInDay', () => {
    // 18:30Z is 00:00 IST on the 11th, so a UTC-slice would bucket this wrongly.
    expect(attendanceDay({ checkIn: '2026-03-10T18:30:00.000Z' }, 'Asia/Kolkata')).toBe('2026-03-11')
  })

  it('falls back to date when checkIn is absent', () => {
    expect(attendanceDay({ date: '2026-03-10T18:30:00.000Z' }, 'Asia/Kolkata')).toBe('2026-03-11')
  })

  /**
   * A zone east of UTC pushes a late-UTC check-in onto the gym's *next* calendar
   * day. A UTC slice of the same instant reports the 10th and files the check-in
   * under the wrong day.
   */
  it('shifts the day forward for a zone east of UTC', () => {
    // 14:00Z is 03:00 on the 11th in Auckland (UTC+13 in March).
    expect(attendanceDay({ checkIn: '2026-03-10T14:00:00.000Z' }, 'Pacific/Auckland')).toBe('2026-03-11')
  })

  it('shifts the day backward for a zone west of UTC', () => {
    // 02:00Z is 21:00 on the 9th in New York (UTC-5).
    expect(attendanceDay({ checkIn: '2026-03-10T02:00:00.000Z' }, 'America/New_York')).toBe('2026-03-09')
  })

  it('accepts a Date as well as a string', () => {
    expect(attendanceDay({ checkIn: new Date('2026-03-10T18:30:00.000Z') }, 'Asia/Kolkata')).toBe('2026-03-11')
  })

  it('returns empty for a missing record', () => {
    expect(attendanceDay(null, 'Asia/Kolkata')).toBe('')
    expect(attendanceDay(undefined, 'Asia/Kolkata')).toBe('')
  })

  it('falls back to the default zone for an unknown timezone', () => {
    expect(attendanceDay({ checkIn: '2026-03-10T18:30:00.000Z' }, 'Not/AZone')).toBe('2026-03-11')
  })
})

describe('isOpenSession', () => {
  it('treats a missing or empty checkOut as open', () => {
    expect(isOpenSession({ checkIn: 'x' })).toBe(true)
    expect(isOpenSession({ checkIn: 'x', checkOut: '' })).toBe(true)
  })

  /**
   * `checkOut: ''` is what the app writes for an open session, and a whitespace
   * value can appear from a manual console edit. Treating it as closed would hide
   * a member who is still in the gym from the duplicate guard.
   */
  it('treats a whitespace checkOut as open', () => {
    expect(isOpenSession({ checkIn: 'x', checkOut: '   ' })).toBe(true)
  })

  it('treats any timestamp as closed', () => {
    expect(isOpenSession({ checkIn: 'x', checkOut: '2026-03-10T07:00:00.000Z' })).toBe(false)
  })

  it('is false for a missing record', () => {
    expect(isOpenSession(null)).toBe(false)
    expect(isOpenSession(undefined)).toBe(false)
  })
})

describe('formatDuration', () => {
  it('formats minutes and hours', () => {
    expect(formatDuration(25 * 60000)).toBe('25m')
    expect(formatDuration(85 * 60000)).toBe('1h 25m')
    expect(formatDuration(120 * 60000)).toBe('2h')
  })

  it('uses <1m instead of a misleading 0m', () => {
    expect(formatDuration(0)).toBe('<1m')
    expect(formatDuration(30 * 1000)).toBe('<1m')
  })

  it('returns a dash for unusable input', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(Number.NaN)).toBe('—')
  })
})

describe('sessionDurationMs', () => {
  it('measures a closed visit from check-in to check-out', () => {
    expect(
      sessionDurationMs({
        checkIn: '2026-03-10T05:00:00.000Z',
        checkOut: '2026-03-10T06:30:00.000Z',
      })
    ).toBe(90 * 60000)
  })

  it('measures an open visit up to now', () => {
    expect(
      sessionDurationMs(
        { checkIn: '2026-03-10T05:00:00.000Z', checkOut: '' },
        new Date('2026-03-10T05:30:00.000Z')
      )
    ).toBe(30 * 60000)
  })

  it('clamps a negative span caused by clock skew', () => {
    expect(
      sessionDurationMs(
        { checkIn: '2026-03-10T06:00:00.000Z', checkOut: '2026-03-10T05:00:00.000Z' }
      )
    ).toBe(0)
  })
})

describe('normalizeClosingTime', () => {
  it('accepts a single-digit hour and pads it', () => {
    expect(normalizeClosingTime('9:05')).toBe('09:05')
  })

  it('falls back to end of day for invalid or empty values', () => {
    expect(normalizeClosingTime('')).toBe('23:59')
    expect(normalizeClosingTime('24:00')).toBe('23:59')
    expect(normalizeClosingTime('not a time')).toBe('23:59')
  })
})

describe('closingInstantForEntry', () => {
  it('uses the check-in day and the gym timezone', () => {
    // 10:00 IST on 10 March, closing at 23:00 IST = 17:30Z.
    expect(
      closingInstantForEntry(
        { checkIn: '2026-03-10T04:30:00.000Z', checkInDay: '2026-03-10' },
        '23:00',
        'Asia/Kolkata'
      )
    ).toBe('2026-03-10T17:30:00.000Z')
  })

  it('does not roll an old session onto today', () => {
    // The visit began on the 9th; it must close at the 9th's closing time.
    expect(
      closingInstantForEntry(
        { checkIn: '2026-03-09T04:30:00.000Z', checkInDay: '2026-03-09' },
        '23:00',
        'Asia/Kolkata'
      )
    ).toBe('2026-03-09T17:30:00.000Z')
  })
})

describe('planAutoCheckouts', () => {
  const open = {
    id: 'a1',
    memberId: 'm1',
    checkIn: '2026-03-10T04:30:00.000Z',
    checkInDay: '2026-03-10',
    checkOut: '',
  }

  it('closes an open session after the gym closing time', () => {
    const plan = planAutoCheckouts([open], {
      closingTime: '23:00',
      timezone: 'Asia/Kolkata',
      now: new Date('2026-03-10T18:00:00.000Z'), // 23:30 IST
    })
    expect(plan).toHaveLength(1)
    expect(plan[0].checkOut).toBe('2026-03-10T17:30:00.000Z')
  })

  it('leaves a session open before closing time', () => {
    expect(
      planAutoCheckouts([open], {
        closingTime: '23:00',
        timezone: 'Asia/Kolkata',
        now: new Date('2026-03-10T12:00:00.000Z'), // 17:30 IST
      })
    ).toHaveLength(0)
  })

  it('ignores sessions that are already closed', () => {
    expect(
      planAutoCheckouts([{ ...open, checkOut: '2026-03-10T06:00:00.000Z' }], {
        closingTime: '23:00',
        timezone: 'Asia/Kolkata',
        now: new Date('2026-03-11T00:00:00.000Z'),
      })
    ).toHaveLength(0)
  })
})

describe('attendanceSourceLabel', () => {
  it('names every source the app writes', () => {
    expect(attendanceSourceLabel('qr')).toBe('QR')
    expect(attendanceSourceLabel('kiosk')).toBe('Kiosk')
    expect(attendanceSourceLabel('self')).toBe('Self')
    expect(attendanceSourceLabel('auto')).toBe('Auto')
    expect(attendanceSourceLabel('manual')).toBe('Manual')
    expect(attendanceSourceLabel(undefined)).toBe('Manual')
  })
})