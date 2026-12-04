import { describe, expect, it } from 'vitest'
import { toDateInputValue } from '@/utils/dateHelpers'

const localToday = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

describe('toDateInputValue', () => {
  it('still defaults an omitted argument to today for form defaults', () => {
    expect(toDateInputValue()).toBe(localToday())
  })

  /**
   * The bug: `toDateInputValue(initial.dob)` passed `undefined` for a member
   * with no date of birth, and the default parameter turned that into today.
   * Editing and saving the member then stored today as their DOB.
   */
  it('returns an empty string for an explicitly empty date', () => {
    expect(toDateInputValue(undefined)).toBe('')
    expect(toDateInputValue(null)).toBe('')
    expect(toDateInputValue('')).toBe('')
  })

  it('formats a real date as a local YYYY-MM-DD day', () => {
    expect(toDateInputValue('2026-03-04')).toBe('2026-03-04')
    expect(toDateInputValue(new Date(2026, 0, 9))).toBe('2026-01-09')
  })

  it('returns an empty string for an unparseable value', () => {
    expect(toDateInputValue('not-a-date')).toBe('')
  })
})
