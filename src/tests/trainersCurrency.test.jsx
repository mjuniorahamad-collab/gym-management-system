import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Trainers from '@/pages/Trainers'
import { formatCurrency } from '@/utils/formatters'

vi.mock('@/services/firestore', () => ({
  createDoc: vi.fn(),
  updateDocById: vi.fn(),
  removeDoc: vi.fn(),
}))

vi.mock('@/services/audit', () => ({ logAudit: vi.fn() }))

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ can: () => true, hasRole: () => true }),
}))

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))

// A Nepali gym: every other screen prints रू, so the trainers rate must too.
vi.mock('@/context/SettingsContext', () => ({
  useSettings: () => ({ settings: { currency: 'NPR', gymName: 'Iron House' } }),
}))

vi.mock('@/hooks/useFirestore', () => ({
  useCollection: () => ({
    items: [
      {
        id: 't1',
        name: 'Rakesh Thapa',
        email: 'rakesh@example.com',
        specialization: 'Strength',
        hourlyRate: 1200,
        active: true,
      },
    ],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

describe('Trainers currency', () => {
  it('renders the hourly rate in the gym currency, not a hardcoded rupee sign', () => {
    render(<Trainers />)

    expect(screen.getByText(`${formatCurrency(1200, 'NPR')}/hr`)).toBeInTheDocument()
    expect(screen.queryByText('₹1,200/hr')).not.toBeInTheDocument()
  })
})
