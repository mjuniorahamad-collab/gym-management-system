import { describe, expect, it } from 'vitest'
import { activeMembers, isArchived } from '@/utils/memberArchive'

describe('member archive helpers', () => {
  it('treats only a real archivedAt value as archived', () => {
    expect(isArchived({ id: 'm1' })).toBe(false)
    expect(isArchived({ id: 'm1', archivedAt: null })).toBe(false)
    expect(isArchived({ id: 'm1', archivedAt: '2026-12-11T00:00:00.000Z' })).toBe(true)
  })

  it('keeps active members and drops archived ones', () => {
    const members = [{ id: 'a' }, { id: 'b', archivedAt: '2026-12-11T00:00:00.000Z' }]
    expect(activeMembers(members).map((m) => m.id)).toEqual(['a'])
    expect(activeMembers(null)).toEqual([])
  })
})
