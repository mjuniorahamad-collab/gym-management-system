import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Dumbbell,
  KeyRound,
  Lock,
  MonitorSmartphone,
  ScanLine,
  XCircle,
} from 'lucide-react'
import { useCollection } from '@/hooks/useFirestore'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { checkInMember, checkOutMember } from '@/services/attendanceSessions'
import { QrScanner } from '@/components/common/QrScanner'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { memberDisplayStatus } from '@/utils/memberStatus'
import { isArchived } from '@/utils/memberArchive'
import {
  formatDuration,
  isOpenSession,
  sessionDurationMs,
} from '@/utils/attendance'

const PIN_KEY = 'himalye.kioskPin'
const UNLOCK_KEY = 'himalye.kioskUnlocked'

function readPin() {
  try {
    return localStorage.getItem(PIN_KEY) || ''
  } catch {
    return ''
  }
}

/**
 * Entrance kiosk: a staff-unlocked tablet where a member scans their own card.
 *
 * The device must already be signed in as staff (the route is behind
 * ProtectedRoute), and the PIN keeps a member from reaching the rest of the
 * app on the same browser. The PIN lives in this device's localStorage — it is
 * a local lock, not a replacement for the staff login.
 *
 * One scan toggles the visit: checked out -> check in; already in -> check out.
 * The result screen offers the other action explicitly, so a member who scans
 * twice by mistake can undo it.
 */
export default function Kiosk() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const { timezone, settings } = useSettings()
  const canWrite = can('attendance.write')

  const { items: members, loading: membersLoading } = useCollection('members')
  const { items: memberships } = useCollection('memberships')
  const { items: freezes } = useCollection('membershipFreezes')
  const { items: attendance } = useCollection('attendance')

  const [pin, setPin] = useState(readPin)
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(UNLOCK_KEY) === '1'
    } catch {
      return false
    }
  })
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [manualNo, setManualNo] = useState('')
  const [phone4, setPhone4] = useState('')
  const [manualError, setManualError] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members])
  const openEntries = useMemo(() => {
    const map = new Map()
    for (const a of attendance) {
      if (isOpenSession(a)) map.set(a.memberId, a)
    }
    return map
  }, [attendance])

  useEffect(() => {
    if (!result) return undefined
    // A member walks away without reading the screen; reset for the next person.
    const timer = setTimeout(() => setResult(null), 9000)
    return () => clearTimeout(timer)
  }, [result])

  const lock = () => {
    try {
      sessionStorage.removeItem(UNLOCK_KEY)
    } catch {
      // Storage can be unavailable in private mode; in-memory state still locks.
    }
    setUnlocked(false)
    setPinInput('')
    setResult(null)
  }

  const handleSetPin = (event) => {
    event.preventDefault()
    const value = pinInput.trim()
    if (!/^\d{4,8}$/.test(value)) {
      setPinError('Use 4 to 8 digits')
      return
    }
    try {
      localStorage.setItem(PIN_KEY, value)
    } catch {
      setPinError('This browser cannot save the PIN. Use a normal browser window.')
      return
    }
    setPin(value)
    setPinInput('')
    setPinError('')
    try {
      sessionStorage.setItem(UNLOCK_KEY, '1')
    } catch {
      // Ignored: the device is unlocked for this page load.
    }
    setUnlocked(true)
  }

  const handleUnlock = (event) => {
    event.preventDefault()
    if (pinInput.trim() !== pin) {
      setPinError('Wrong PIN')
      setPinInput('')
      return
    }
    try {
      sessionStorage.setItem(UNLOCK_KEY, '1')
    } catch {
      // Ignored.
    }
    setPinInput('')
    setPinError('')
    setUnlocked(true)
  }

  const handleMember = async (member) => {
    if (!member || busy || !canWrite) return
    setBusy(true)
    setManualError('')
    try {
      const open = openEntries.get(member.id)
      if (open) {
        await checkOutMember({ memberId: member.id, timezone, source: 'kiosk' })
        setResult({
          tone: 'success',
          title: `See you soon, ${member.name.split(' ')[0]}`,
          message: `Checked out after ${formatDuration(sessionDurationMs(open, new Date()))}.`,
        })
        return
      }

      if (isArchived(member)) {
        setResult({
          tone: 'error',
          title: 'Membership is not active',
          message: 'This member has left the gym. Please see the front desk.',
        })
        return
      }

      const status = memberDisplayStatus({
        member,
        memberships,
        freezes,
        timezone,
      })
      if (status === 'expired') {
        setResult({
          tone: 'error',
          title: 'Membership expired',
          message: 'Please see the front desk to renew, then scan again.',
        })
        return
      }

      await checkInMember({
        memberId: member.id,
        memberName: member.name,
        source: 'kiosk',
        timezone,
      })
      setResult({
        tone: 'success',
        title: `Welcome, ${member.name.split(' ')[0]}`,
        message: 'You are checked in. Scan again when you leave.',
        memberId: member.id,
      })
    } catch (e) {
      if (e?.code === 'already-checked-in') {
        setResult({
          tone: 'info',
          title: 'Already checked in',
          message: 'This member already has an open visit.',
          memberId: member.id,
        })
      } else if (e?.code === 'not-checked-in') {
        setResult({
          tone: 'info',
          title: 'Not checked in',
          message: 'There is no open visit to close. Scan again to check in.',
        })
      } else {
        setResult({
          tone: 'error',
          title: 'Could not update attendance',
          message: e?.message || 'Please see the front desk.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const resolveCode = (raw) => {
    const code = String(raw || '').trim()
    if (!code) return null
    const lowered = code.toLowerCase()
    return (
      members.find((m) => m.id === code) ||
      members.find((m) => String(m.memberNo || '').toLowerCase() === lowered) ||
      null
    )
  }

  const handleScan = (value) => {
    setScanOpen(false)
    const member = resolveCode(value)
    if (!member) {
      setResult({
        tone: 'error',
        title: 'Card not recognised',
        message: 'Please see the front desk.',
      })
      return
    }
    handleMember(member)
  }

  const handleManual = (event) => {
    event.preventDefault()
    const no = manualNo.trim().toLowerCase()
    const last4 = phone4.trim()
    if (!no || !/^\d{4}$/.test(last4)) {
      setManualError('Enter the member number and the last 4 digits of the phone')
      return
    }
    const member = members.find(
      (m) =>
        String(m.memberNo || '').toLowerCase() === no &&
        String(m.phone || '').replace(/\D/g, '').endsWith(last4)
    )
    if (!member) {
      setManualError('No member matches those details')
      return
    }
    setManualNo('')
    setPhone4('')
    handleMember(member)
  }

  const handleResultCheckOut = async () => {
    const member = memberMap[result?.memberId]
    if (!member || busy) return
    // Close the pointer directly. The live subscription may not have echoed the
    // check-in yet, and re-running handleMember would then try to check in again
    // and answer "already checked in" instead of checking out.
    setBusy(true)
    try {
      await checkOutMember({ memberId: member.id, timezone, source: 'kiosk' })
      setResult({
        tone: 'success',
        title: `See you soon, ${member.name.split(' ')[0]}`,
        message: 'Checked out. Scan again next time.',
      })
    } catch (e) {
      setResult({
        tone: e?.code === 'not-checked-in' ? 'info' : 'error',
        title: e?.code === 'not-checked-in' ? 'Not checked in' : 'Could not check out',
        message: e?.code === 'not-checked-in' ? 'There is no open visit to close.' : e?.message || 'Please see the front desk.',
      })
    } finally {
      setBusy(false)
    }
  }

  if (!canWrite) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-center text-slate-200">
        <div>
          <p className="text-lg font-semibold">Kiosk needs attendance access</p>
          <p className="mt-2 text-sm text-slate-400">
            Ask an owner, admin or front-desk account to open this device.
          </p>
          <Button className="mt-4" variant="outline" onClick={() => navigate('/attendance')}>
            Back to attendance
          </Button>
        </div>
      </div>
    )
  }

  if (!unlocked) {
    const settingPin = !pin
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#08090a] p-4">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500 text-[#0b0d06]">
            <KeyRound size={24} />
          </div>
          <h1 className="mt-4 text-lg font-bold text-white">
            {settingPin ? 'Set the kiosk PIN' : 'Unlock kiosk'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {settingPin
              ? 'Staff only. The member sees the scan screen after this.'
              : 'Enter the PIN set on this device.'}
          </p>
          <form onSubmit={settingPin ? handleSetPin : handleUnlock} className="mt-5 space-y-3">
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))
                setPinError('')
              }}
              placeholder={settingPin ? 'New PIN (4–8 digits)' : 'PIN'}
              aria-label="Kiosk PIN"
            />
            {pinError && <p className="text-xs font-medium text-rose-400">{pinError}</p>}
            <Button type="submit" className="w-full">
              {settingPin ? 'Set PIN and open' : 'Open kiosk'}
            </Button>
          </form>
          <button
            type="button"
            onClick={() => navigate('/attendance')}
            className="mt-4 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300"
          >
            <ArrowLeft size={12} /> Back to attendance
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f5ee] dark:bg-[#08090a]">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/10">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 text-[#0b0d06]">
            <Dumbbell size={18} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {settings.gymName || 'Gym'} · Kiosk
            </p>
            <p className="text-[11px] text-slate-500">Scan your card to check in or out</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={lock}>
            <Lock size={14} /> Lock
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/attendance')}>
            <MonitorSmartphone size={14} /> Staff view
          </Button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4">
        {result ? (
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-white/[0.04]">
            <div
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
                result.tone === 'success'
                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : result.tone === 'error'
                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                    : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400'
              }`}
            >
              {result.tone === 'success' ? <CheckCircle2 size={32} /> : <XCircle size={32} />}
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-white">{result.title}</h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{result.message}</p>
            {result.memberId && (
              <Button variant="outline" className="mt-5" onClick={handleResultCheckOut} loading={busy}>
                Check out now
              </Button>
            )}
          </div>
        ) : membersLoading ? (
          <Spinner label="Loading members…" />
        ) : (
          <div className="w-full max-w-md space-y-4">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              disabled={busy}
              className="flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-indigo-300 bg-white px-6 py-12 text-indigo-600 shadow-sm transition hover:border-indigo-500 hover:bg-indigo-50 disabled:opacity-60 dark:border-indigo-500/40 dark:bg-white/[0.04] dark:text-indigo-300 dark:hover:bg-indigo-500/10"
            >
              <ScanLine size={56} />
              <span className="text-lg font-bold">Scan your card</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Hold the QR code in front of the camera
              </span>
            </button>

            <details className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.04]">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">
                No card? Enter your details
              </summary>
              <form onSubmit={handleManual} className="mt-3 space-y-3">
                <Input
                  value={manualNo}
                  onChange={(e) => {
                    setManualNo(e.target.value)
                    setManualError('')
                  }}
                  placeholder="Member number"
                  aria-label="Member number"
                />
                <Input
                  type="tel"
                  inputMode="numeric"
                  value={phone4}
                  onChange={(e) => {
                    setPhone4(e.target.value.replace(/\D/g, '').slice(0, 4))
                    setManualError('')
                  }}
                  placeholder="Last 4 digits of phone"
                  aria-label="Last 4 digits of phone"
                />
                {manualError && <p className="text-xs font-medium text-rose-500">{manualError}</p>}
                <Button type="submit" variant="outline" className="w-full" loading={busy}>
                  Continue
                </Button>
              </form>
            </details>
          </div>
        )}
      </main>

      {scanOpen && <QrScanner onScan={handleScan} onClose={() => setScanOpen(false)} />}
    </div>
  )
}
