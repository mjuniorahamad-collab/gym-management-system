import { describe, expect, it } from 'vitest'
import { rangeTotals } from '@/utils/reportRange'

const RANGE = { from: '2026-01-01', to: '2026-01-31' }
const TZ = 'Asia/Kolkata'

describe('rangeTotals active members', () => {
  /**
   * The reports page derives each member's status from their membership
   * periods. It must pass that count through untouched: the stored `status`
   * field is a projection this project never runs, so recomputing the count
   * inside rangeTotals would report 0 for current memberships.
   */
  it('passes the derived count through unchanged', () => {
    const totals = rangeTotals({ payments: [], expenses: [], activeMembers: 9 }, RANGE, TZ)
    expect(totals.active).toBe(9)
  })
})
