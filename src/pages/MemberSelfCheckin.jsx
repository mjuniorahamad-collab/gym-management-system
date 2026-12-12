import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, Dumbbell, LogIn, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { formatDuration } from '@/utils/attendance'
import {
  fetchMemberSelfStatus,
  memberSelfCheckIn,
  memberSelfCheckOut,
} from '@/services/memberSelfService'

/**
 * The member's own check-in page, opened from the personal link.
 *
 * No staff login: the token in the URL is the credential, and the Cloud Function
 * decides what it may do. The page is deliberately light and single-purpose so
 * it works on a phone in the gym lobby.
 */
function messageFor(error) {
  switch (error?.code) {
    case 'invalid-link':
      return 'This link is not valid. Ask the gym for a new link.'
    case 'member-inactive':
      return 'This membership is not active. Please see the front desk.'
    case 'member-expired':
      return 'Your membership has expired. Please see the front desk to renew.'
    case 'not-enabled':
      return 'Self check-in is not switched on for this gym yet.'
    default:
      return error?.message || 'Could not reach the gym. Check your internet and try again.'
  }
}

export default function MemberSelfCheckin() {
  const { token } = useParams()
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const fetchedAt = useRef(Date.now())

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchMemberSelfStatus(token)
      .then((data) => {
        if (!active) return
        fetchedAt.current = Date.now()
        setStatus(data)
      })
      .catch((e) => {
        if (active) setError(messageFor(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  // A live visit keeps counting while the page stays open.
  useEffect(() => {
    if (status?.state !== 'in') return undefined
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [status?.state])

  const act = async (action) => {
    if (busy) return
    setBusy(true)
    setNotice('')
    setActionError('')
    try {
      const data = action === 'checkIn' ? await memberSelfCheckIn(token) : await memberSelfCheckOut(token)
      fetchedAt.current = Date.now()
      setNow(Date.now())
      setStatus(data)
      setNotice(
        action === 'checkIn'
          ? 'You are checked in. Enjoy your workout.'
          : 'You are checked out. See you next time.'
      )
    } catch (e) {
      // A failed action must not replace the page: the member can retry the
      // same button once the phone is back online.
      setActionError(messageFor(e))
    } finally {
      setBusy(false)
    }
  }

  const liveDuration =
    status?.state === 'in' && Number.isFinite(status.durationMs)
      ? status.durationMs + Math.max(0, now - fetchedAt.current)
      : null

  return (
    <div className="min-h-screen bg-[#f3f5ee] px-4 py-8 text-slate-900">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-[#0b0d06]">
            <Dumbbell size={20} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{status?.gymName || 'Gym check-in'}</p>
            <p className="text-[11px] text-slate-500">Check in and out from your phone</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {loading ? (
            <div className="flex justify-center py-8">
              <Spinner label="Loading…" />
            </div>
          ) : error ? (
            <div className="text-center">
              <p className="text-lg font-bold">Link problem</p>
              <p className="mt-2 text-sm text-slate-500">{error}</p>
            </div>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {status?.memberNo ? `Member ${status.memberNo}` : 'Member'}
              </p>
              <h1 className="mt-1 text-2xl font-extrabold">{status?.memberName || 'Member'}</h1>

              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                {status?.state === 'in' ? (
                  <>
                    <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                      <CheckCircle2 size={16} /> You are in the gym
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">
                      {formatDuration(liveDuration)}
                    </p>
                  </>
                ) : (
                  <p className="text-sm font-semibold text-slate-600">
                    You are not checked in.
                  </p>
                )}
              </div>

              {actionError && (
                <p className="mt-4 text-sm font-medium text-rose-600">{actionError}</p>
              )}
              {notice && <p className="mt-4 text-sm font-medium text-emerald-700">{notice}</p>}

              <div className="mt-5">
                {status?.state === 'in' ? (
                  <Button
                    className="w-full"
                    variant="outline"
                    loading={busy}
                    onClick={() => act('checkOut')}
                  >
                    <LogOut size={16} /> Check out
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    loading={busy}
                    onClick={() => act('checkIn')}
                  >
                    <LogIn size={16} /> Check in
                  </Button>
                )}
              </div>

              <p className="mt-4 text-center text-[11px] text-slate-400">
                Keep this page private. Anyone with this link can use your check-in.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
