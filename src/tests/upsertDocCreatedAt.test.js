import { beforeEach, describe, expect, it, vi } from 'vitest'

// The service must run against the in-memory store, which is also the path the
// demo build uses. Firestore itself is not configured in this suite.
vi.mock('@/firebase', () => ({ isFirebaseConfigured: false, db: null }))

const { getById, upsertDoc } = await import('@/services/firestore')
const { store } = await import('@/services/mockStore')

beforeEach(() => {
  store.bookings.length = 0
  store.counters = {}
})

describe('upsertDoc createdAt', () => {
  /**
   * Every list reads through orderBy('createdAt'), and Firestore omits
   * documents that lack the field. A booking written by upsertDoc therefore
   * never appeared in the class, so the class always looked empty and its
   * capacity guard counted zero.
   */
  it('stamps createdAt when the document is created', async () => {
    await upsertDoc('bookings', 'cl1__m1', { classId: 'cl1', memberId: 'm1', status: 'booked' })

    const created = await getById('bookings', 'cl1__m1')
    expect(created.createdAt).toBeTruthy()
    expect(created.updatedAt).toBeTruthy()
  })

  it('keeps the original createdAt when the same id is upserted again', async () => {
    await upsertDoc('bookings', 'cl1__m1', { classId: 'cl1', memberId: 'm1', status: 'booked' })
    const first = await getById('bookings', 'cl1__m1')

    await upsertDoc('bookings', 'cl1__m1', { status: 'cancelled' })

    const second = await getById('bookings', 'cl1__m1')
    expect(second.createdAt).toBe(first.createdAt)
    expect(second.status).toBe('cancelled')
    expect(second.classId).toBe('cl1')
  })
})
