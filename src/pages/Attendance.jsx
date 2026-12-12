import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  MonitorSmartphone,
  Moon,
  QrCode,
  Search,
  UserCheck,
} from 'lucide-react'
import { useCollection } from '@/hooks/useFirestore'
import { useToday } from '@/hooks/useToday'
import { useSettings } from '@/context/SettingsContext'
import { checkInMember, checkOutMember } from '@/services/attendanceSessions'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadErrorState } from '@/components/ui/LoadErrorState'
import { SearchInput } from '@/components/ui/SearchInput'
import { Spinner } from '@/components/ui/Spinner'
import { StatCard } from '@/components/charts/StatCard'
import { QrScanner } from '@/components/common/QrScanner'
import { formatDateTime, formatNumber } from '@/utils/formatters'
import {
  attendanceDay,
  attendanceSourceLabel,
  formatDuration,
  isOpenSession,
  planAutoCheckouts,
  sessionDurationMs,
} from '@/utils/attendance'
import { isArchived } from '@/utils/memberArchive'

/** Re-renders once a minute so an open visit's duration keeps counting. */
function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

export default function Attendance() {
  const { can } = useAuth()
  const toast = useToast()
  const { timezone, settings } = useSettings()

  const {
    items: attendance,
    loading,
    error: attendanceError,
    reload: reloadAttendance,
  } = useCollection('attendance')
  const { items: members, error: membersError, reload: reloadMembers } = useCollection('members')
  const loadError = attendanceError || membersError

  const [search, setSearch] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const todayStart = useToday()
  const now = useNow()
  const closingTime = settings?.closingTime

  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members])

  const todaysEntries = useMemo(
    () =>
      attendance
        .filter((a) => attendanceDay(a, timezone) === todayStart)
        .sort((a, b) => String(b.checkIn || b.date).localeCompare(String(a.checkIn || a.date))),
    [attendance, todayStart, timezone]
  )

  /**
   * Members currently in the gym, from open sessions on ANY day.
   *
   * Deriving this from `todaysEntries` alone was wrong for a session that began
   * at 23:50 and is still open at 00:10: that record is in yesterday's list, so
   * the member appeared to have no open session, the "currently checked in"
   * count under-reported, and the quick check-in card offered to check them in a
   * second time. The server-side session pointer rejects that write, but the UI
   * must not invite it.
   */
  const openEntries = useMemo(() => {
    const map = new Map()
    for (const a of attendance) {
      if (isOpenSession(a)) map.set(a.memberId, a)
    }
    return map
  }, [attendance])

  const openSessions = useMemo(() => new Set(openEntries.keys()), [openEntries])

  /**
   * Sessions that started before today and are still open. They are separated
   * from today's log because their check-in date is not today — and before this
   * list existed there was no Check out button for them anywhere on the page.
   */
  const overnightEntries = useMemo(
    () =>
      [...openEntries.values()]
        .filter((a) => attendanceDay(a, timezone) !== todayStart)
        .sort((a, b) => String(a.checkIn || a.date).localeCompare(String(b.checkIn || b.date))),
    [openEntries, todayStart, timezone]
  )

  const checkedOutTodayCount = useMemo(
    () => todaysEntries.filter((a) => !isOpenSession(a)).length,
    [todaysEntries]
  )

  const filteredMembers = useMemo(() => {
    // A member marked as left is not offered for check-in. Their past attendance
    // and live session still render, because memberMap keeps every member.
    const candidates = members.filter((m) => !isArchived(m))
    const q = search.trim().toLowerCase()
    if (!q) return candidates.slice(0, 8)
    // Guarded: a legacy or partially written member document without a name
    // would otherwise throw here and take the whole quick check-in card down.
    return candidates
      .filter(
        (m) =>
          String(m.name || '').toLowerCase().includes(q) ||
          String(m.phone || '').includes(q) ||
          String(m.memberNo || '').toLowerCase().includes(q)
      )
      .slice(0, 8)
  }, [members, search])

  const canWrite = can('attendance.write')

  // openSessions is derived from the realtime subscription, so a check-in that
  // has been accepted but not yet echoed back is invisible to it. Two check-ins
  // issued back to back - a double click, or Enter pressed twice in the QR field
  // while the first write is still in flight - would both pass the duplicate
  // check and both be written. This set is updated synchronously, so the second
  // call sees it before any re-render, and it holds only in-flight writes: a
  // member who checks out is free to check in again, as before.
  const checkInsInFlight = useRef(new Set())

  // Returns whether the member was actually checked in, so the QR path can keep
  // the scanned ID in the field when the write fails.
  const handleCheckIn = async (memberId, source = 'manual') => {
    if (!memberId || !canWrite) return false
    if (isArchived(memberMap[memberId])) {
      toast.error('This member has left the gym')
      return false
    }
    if (checkInsInFlight.current.has(memberId)) return false
    // Fast client-side guard for the common case, using the loaded collection.
    // It is NOT the duplicate check: this subscription can lag, so the
    // authoritative test happens server-side in the same transaction that writes
    // the record. This only saves a round trip for an obvious repeat.
    if (openSessions.has(memberId)) {
      toast.info('Already checked in today')
      return false
    }
    checkInsInFlight.current.add(memberId)
    setSubmitting(true)
    try {
      // Stamped at write time, not read from render state: a front-desk tab left
      // open across midnight would otherwise record the check-in against the
      // previous day, corrupting the attendance history it is reporting on.
      // `now` is captured here so a transaction retry cannot rewrite it.
      await checkInMember({
        memberId,
        memberName: memberMap[memberId]?.name,
        source,
        timezone,
      })
      toast.success(`${memberMap[memberId]?.name} checked in`)
      return true
    } catch (e) {
      // The transaction rejected a duplicate that this device's snapshot had not
      // yet seen. Report it as a duplicate rather than a failure, so staff are
      // not sent looking for a problem that does not exist.
      if (e?.code === 'already-checked-in') {
        toast.info('Already checked in today')
      } else {
        toast.error(e.message || 'Check-in failed')
      }
      return false
    } finally {
      checkInsInFlight.current.delete(memberId)
      setSubmitting(false)
    }
  }

  const handleCheckOut = async (entry, source = 'manual') => {
    if (!canWrite) return
    setSubmitting(true)
    try {
      // Routed through the session pointer so the release and the checkOut write
      // are one transaction. Writing them separately could strand the pointer
      // and block the member from ever checking in again.
      await checkOutMember({ memberId: entry.memberId, timezone, source })
      toast.success('Checked out')
    } catch (e) {
      if (e?.code === 'not-checked-in') {
        toast.info('This member is not currently checked in')
      } else {
        toast.error(e.message || 'Check-out failed')
      }
    } finally {
      setSubmitting(false)
    }
  }

  /**
   * Resolves a scanned/pasted code to a member. The card QR holds the raw
   * member id today; the member number is accepted too, so a damaged QR can be
   * typed in from the card.
   */
  const checkInByCode = async (value, source = 'qr') => {
    const code = String(value || '').trim()
    if (!code || !canWrite) return false
    const lowered = code.toLowerCase()
    const member =
      members.find((m) => m.id === code) ||
      members.find((m) => String(m.memberNo || '').toLowerCase() === lowered)
    if (!member) {
      toast.error('Unknown member ID')
      return false
    }
    // Keep the scanned ID when the check-in is rejected as a duplicate, or if
    // the write fails - otherwise staff have to re-scan a member they already
    // scanned correctly. The field is cleared only once the write is confirmed.
    if (openSessions.has(member.id)) {
      toast.info('Already checked in today')
      return false
    }
    return handleCheckIn(member.id, source)
  }

  const handleQrCheckIn = async () => {
    const ok = await checkInByCode(qrCode, 'qr')
    if (ok) setQrCode('')
  }

  const handleScan = useCallback(
    async (value) => {
      setScanOpen(false)
      setQrCode(value)
      const ok = await checkInByCode(value, 'qr')
      if (ok) setQrCode('')
    },
    // The handlers read the latest render's members/openSessions. Recreating the
    // callback with them is correct, and the scanner stores it in a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, openSessions, canWrite, toast]
  )

  /**
   * Close sessions that outlived the gym's closing time.
   *
   * This runs once per page load, when there is something to close. It is not a
   * server scheduler: a gym that never opens this page keeps its open rows until
   * the next visit. The write still goes through the session transaction, so a
   * second tab doing the same sweep is harmless.
   */
  const autoSweepRan = useRef(false)
  useEffect(() => {
    if (!canWrite || loading || attendance.length === 0 || autoSweepRan.current) return
    const due = planAutoCheckouts(attendance, { closingTime, timezone, now: new Date() })
    if (due.length === 0) return
    autoSweepRan.current = true
    let cancelled = false
    ;(async () => {
      let closed = 0
      for (const item of due) {
        try {
          await checkOutMember({
            memberId: item.entry.memberId,
            timezone,
            at: item.checkOut,
            source: 'auto',
          })
          closed += 1
        } catch (e) {
          if (e?.code !== 'not-checked-in') {
            // One failed row must not stop the rest of the sweep.
            console.error('[Attendance] auto check-out failed', e)
          }
        }
      }
      if (!cancelled && closed > 0) {
        toast.info(`${closed} forgotten check-out${closed === 1 ? '' : 's'} closed automatically`)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [attendance, canWrite, loading, closingTime, timezone, toast])

  if (loading) return <Spinner label="Loading attendance…" />

  if (loadError) {
    return (
      <LoadErrorState
        label="attendance"
        message={loadError}
        onRetry={() => {
          reloadAttendance()
          reloadMembers()
        }}
      />
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance"
        subtitle={canWrite ? 'Check members in and out' : 'Today’s check-ins and visits'}
        actions={
          canWrite && (
            <a href="/kiosk" className="btn btn-outline">
              <MonitorSmartphone size={16} /> Kiosk mode
            </a>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <StatCard title="Today's check-ins" value={formatNumber(todaysEntries.length)} icon={UserCheck} tone="emerald" />
        <StatCard
          title="Currently in the gym"
          value={formatNumber(openSessions.size)}
          icon={ClipboardCheck}
          tone="indigo"
        />
        <StatCard
          title="Checked out"
          value={formatNumber(checkedOutTodayCount)}
          icon={CheckCircle2}
          tone="sky"
        />
      </div>

      {canWrite && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <CardHeader title="Quick check-in" subtitle="Search a member and tap check in" />
            <CardBody className="space-y-4">
              <SearchInput value={search} onChange={setSearch} placeholder="Name or phone…" />
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {filteredMembers.length === 0 && <EmptyState title="No members match" />}
                {filteredMembers.map((m) => {
                  const checkedIn = openSessions.has(m.id)
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{m.name}</p>
                        <p className="text-xs text-slate-400">{m.phone}</p>
                      </div>
                      {checkedIn ? (
                        <Badge tone="success">In gym</Badge>
                      ) : (
                        <Button size="sm" onClick={() => handleCheckIn(m.id)} loading={submitting}>
                          Check in
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
              {!search.trim() && members.length > 8 && (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Showing the first 8 of {members.length} members — search by name, phone or member
                  number to find anyone else.
                </p>
              )}
            </CardBody>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeader title="Today's log" subtitle={`${todaysEntries.length} entries`} />
            <CardBody className="p-0">
              {todaysEntries.length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  title="No check-ins today"
                  description="Check-ins will appear here as members arrive."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {todaysEntries.map((a) => {
                    const member = memberMap[a.memberId]
                    const duration = sessionDurationMs(a, now)
                    return (
                      <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="avatar bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                            {member?.name?.slice(0, 1) || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                              {member?.name || 'Unknown member'}
                            </p>
                            <p className="truncate text-xs text-slate-400">
                              {formatDateTime(a.checkIn)}
                              {a.checkOut ? ` → ${formatDateTime(a.checkOut)}` : ''}
                              {a.checkOut ? ` · ${formatDuration(duration)}` : ` · In gym ${formatDuration(duration)}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={a.source === 'qr' || a.source === 'kiosk' ? 'indigo' : 'neutral'}>
                            {attendanceSourceLabel(a.source)}
                          </Badge>
                          {a.checkOut ? (
                            <Badge tone={a.checkOutSource === 'auto' ? 'warning' : 'neutral'}>
                              {a.checkOutSource === 'auto' ? 'Auto' : 'Done'}
                            </Badge>
                          ) : (
                            <Button variant="outline" size="sm" onClick={() => handleCheckOut(a)} loading={submitting}>
                              Check out
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {canWrite && overnightEntries.length > 0 && (
        <Card>
          <CardHeader
            title="Still in the gym from before today"
            subtitle="Close these sessions so their visit time stops counting"
            actions={<Moon size={16} className="text-indigo-400" />}
          />
          <CardBody className="p-0">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {overnightEntries.map((a) => {
                const member = memberMap[a.memberId]
                return (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                        {member?.name || 'Unknown member'}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        In since {formatDateTime(a.checkIn)} · In gym {formatDuration(sessionDurationMs(a, now))}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => handleCheckOut(a)} loading={submitting}>
                      Check out
                    </Button>
                  </div>
                )
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {!canWrite && (
        <Card>
          <CardHeader title="Today's log" subtitle={`${todaysEntries.length} entries`} />
          <CardBody className="p-0">
            {todaysEntries.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="No check-ins today" />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todaysEntries.map((a) => {
                  const member = memberMap[a.memberId]
                  return (
                    <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                          {member?.name || 'Unknown member'}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {formatDateTime(a.checkIn)}
                          {a.checkOut ? ` → ${formatDateTime(a.checkOut)} · ${formatDuration(sessionDurationMs(a, now))}` : ' · In gym'}
                        </p>
                      </div>
                      <Badge tone={a.source === 'qr' || a.source === 'kiosk' ? 'indigo' : 'neutral'}>
                        {attendanceSourceLabel(a.source)}
                      </Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {canWrite && (
        <Card>
          <CardHeader
            title="QR check-in"
            subtitle="Scan a member card with the camera, a USB scanner, or paste the member ID"
          />
          <CardBody className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[260px] flex-1">
                <QrCode size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={qrCode}
                  onChange={(e) => setQrCode(e.target.value)}
                  placeholder="Scan or paste member ID…"
                  className="input pl-9"
                  onKeyDown={(e) => e.key === 'Enter' && handleQrCheckIn()}
                />
              </div>
              <Button variant="outline" onClick={() => setScanOpen(true)}>
                <Camera size={16} /> Camera
              </Button>
              <Button onClick={handleQrCheckIn} loading={submitting}>
                <Search size={16} /> Check in
              </Button>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              A card QR records the visit as QR. The member number works too.
            </p>
          </CardBody>
        </Card>
      )}

      {scanOpen && <QrScanner onScan={handleScan} onClose={() => setScanOpen(false)} />}

      <p className="text-center text-xs text-slate-400 dark:text-slate-600">
        Member self check-in?{' '}
        <a href="/kiosk" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
          Open kiosk mode
        </a>
      </p>
    </div>
  )
}
