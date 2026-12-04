import { describe, expect, it } from 'vitest'
import { memberSearchName } from '@/utils/memberSearch'

/**
 * `member.searchName` is what the members list orders and searches on. If a
 * creation path skips it, that member is excluded from the range query rather
 * than sorted last — so the value has to be produced the same way everywhere.
 */
describe('memberSearchName', () => {
  it('lowercases the name so search is case-insensitive', () => {
    expect(memberSearchName('Rahul Sharma')).toBe('rahul sharma')
    expect(memberSearchName('RAHUL')).toBe('rahul')
    expect(memberSearchName('rahul')).toBe('rahul')
  })

  it('matches the prefix range the members list queries', () => {
    const value = memberSearchName('Sneha Karki')
    // Firestore range: searchName >= term && searchName <= term + '\uf8ff'
    expect(value >= 'sne').toBe(true)
    expect(value <= `sne\uf8ff`).toBe(true)
  })

  it('returns an empty string for a missing name instead of "undefined"', () => {
    expect(memberSearchName(undefined)).toBe('')
    expect(memberSearchName(null)).toBe('')
    expect(memberSearchName('')).toBe('')
  })
})
