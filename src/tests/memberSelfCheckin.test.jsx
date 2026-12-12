import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MemberSelfCheckin from '@/pages/MemberSelfCheckin'

const service = vi.hoisted(() => ({
  fetchMemberSelfStatus: vi.fn(),
  memberSelfCheckIn: vi.fn(),
  memberSelfCheckOut: vi.fn(),
}))

vi.mock('@/services/memberSelfService', () => service)

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/me/token-123']}>
      <Routes>
        <Route path="/me/:token" element={<MemberSelfCheckin />} />
      </Routes>
    </MemoryRouter>
  )
}

const outStatus = {
  ok: true,
  memberName: 'Asha',
  memberNo: 'MEM-0007',
  gymName: 'Himalye',
  state: 'out',
  checkIn: null,
  durationMs: null,
  serverNow: new Date().toISOString(),
}

describe('MemberSelfCheckin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.fetchMemberSelfStatus.mockResolvedValue(outStatus)
    service.memberSelfCheckIn.mockResolvedValue({
      ...outStatus,
      state: 'in',
      checkIn: new Date().toISOString(),
      durationMs: 0,
    })
    service.memberSelfCheckOut.mockResolvedValue({
      ...outStatus,
      state: 'out',
      durationMs: 45 * 60000,
    })
  })

  it('shows the member and checks them in with the link token', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Asha' })).toBeInTheDocument()
    expect(service.fetchMemberSelfStatus).toHaveBeenCalledWith('token-123')

    fireEvent.click(screen.getByRole('button', { name: /Check in/i }))

    await waitFor(() => expect(service.memberSelfCheckIn).toHaveBeenCalledWith('token-123'))
    expect(await screen.findByText('You are in the gym')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Check out/i })).toBeInTheDocument()
    expect(screen.getByText(/You are checked in/)).toBeInTheDocument()
  })

  it('checks an open visit out and shows the visit length', async () => {
    service.fetchMemberSelfStatus.mockResolvedValue({
      ...outStatus,
      state: 'in',
      checkIn: new Date(Date.now() - 45 * 60000).toISOString(),
      durationMs: 45 * 60000,
    })
    renderPage()

    expect(await screen.findByText('45m')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Check out/i }))

    await waitFor(() => expect(service.memberSelfCheckOut).toHaveBeenCalledWith('token-123'))
    expect(await screen.findByText('You are not checked in.')).toBeInTheDocument()
    expect(screen.getByText(/You are checked out/)).toBeInTheDocument()
  })

  it('explains an invalid link instead of showing a stale page', async () => {
    service.fetchMemberSelfStatus.mockRejectedValue(
      Object.assign(new Error('bad token'), { code: 'invalid-link' })
    )
    renderPage()

    expect(await screen.findByText(/This link is not valid/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check in/i })).toBeNull()
  })

  it('asks an expired member to renew at the front desk', async () => {
    service.fetchMemberSelfStatus.mockRejectedValue(
      Object.assign(new Error('expired'), { code: 'member-expired' })
    )
    renderPage()

    expect(
      await screen.findByText(/Your membership has expired/)
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check in/i })).toBeNull()
  })

  it('says when self check-in is not switched on yet', async () => {
    service.fetchMemberSelfStatus.mockRejectedValue(
      Object.assign(new Error('disabled'), { code: 'not-enabled' })
    )
    renderPage()

    expect(
      await screen.findByText(/Self check-in is not switched on/)
    ).toBeInTheDocument()
  })

  it('reports a failed check-in and keeps the button usable', async () => {
    service.memberSelfCheckIn.mockRejectedValue(
      Object.assign(new Error('offline'), { code: 'unavailable' })
    )
    renderPage()

    await screen.findByRole('heading', { name: 'Asha' })
    fireEvent.click(screen.getByRole('button', { name: /Check in/i }))

    expect(await screen.findByText('offline')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Check in/i })).toBeEnabled()
  })
})
