import { createPortal } from 'react-dom'
import { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeft, Copy, CreditCard, Link2, LineChart as LineChartIcon, Pencil, Plus, Printer, QrCode, RefreshCcw, RotateCcw, ScrollText, Share2, Trash2 } from 'lucide-react'
import { getById, updateDocById } from '@/services/firestore'
import { recordPayment } from '@/services/payments'
import { requireReceiptPrefix } from '@/services/receiptPrefixGuard'
import { editMembershipPeriod, deleteMembershipPeriod, applyPTInclusivePriceToPeriod } from '@/services/memberships'
import { getPtSurcharge } from '@/services/pt'
import { getWhatsAppLink } from '@/services/whatsappGroup'
import { getMembershipCharge } from '@/utils/pt'
import { memberDisplayStatus } from '@/utils/memberStatus'
import { addWeightRecord, updateWeightRecord, deleteWeightRecord, setFitnessGoal, parseWeightHistory } from '@/services/weightRecords'
import { useCollection } from '@/hooks/useFirestore'
import { useOnline } from '@/hooks/useOnline'
import { logAudit } from '@/services/audit'
import { restoreMember } from '@/services/memberArchive'
import { ensureMemberLink, getMemberLink, revokeMemberLink } from '@/services/memberLinks'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'
import { MemberPhoto } from '@/components/common/MemberPhoto'
import { MembershipCard } from '@/components/common/MembershipCard'
import { MemberForm } from '@/components/common/MemberForm'
import { PaymentForm } from '@/components/common/PaymentForm'
import { RenewalModal } from '@/components/common/RenewalModal'
import { MembershipPeriodForm } from '@/components/common/MembershipPeriodForm'
import { DeletePeriodConfirm } from '@/components/common/DeletePeriodConfirm'
import { ReceiptModal } from '@/components/common/ReceiptModal'
import { WhatsAppReminderButton } from '@/components/common/WhatsAppReminderButton'
import { WhatsAppGroupButton } from '@/components/common/WhatsAppGroupButton'
import { ShareSummaryModal } from '@/components/common/ShareSummaryModal'
import { WeightForm } from '@/components/common/WeightForm'
import { FitnessGoalForm } from '@/components/common/FitnessGoalForm'
import { WeightProgressChart } from '@/components/charts/WeightProgressChart'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Badge, StatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Tabs } from '@/components/ui/Tabs'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { formatCurrency, formatDate, formatDateTime } from '@/utils/formatters'
import { getCurrentMembershipExpiry, getDaysRemaining } from '@/utils/membership'
import { computeMemberLedger } from '@/utils/dues'
import { gymDayKey, gymTodayKey } from '@/utils/gymTime'
import {
  attendanceSourceLabel,
  formatDuration,
  isOpenSession,
  sessionDurationMs,
} from '@/utils/attendance'
import { memberLinkUrl } from '@/utils/memberLink'
import { PAYMENT_STATUS_LABELS } from '@/utils/renewal'
import { ptSurchargeSchema } from '@/schemas/validationSchemas'

export default function MemberDetail() {
  const { id } = useParams()
  const { can } = useAuth()
  const { settings, timezone } = useSettings()
  const toast = useToast()
  const online = useOnline()

  const [member, setMember] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [editOpen, setEditOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [renewOpen, setRenewOpen] = useState(false)
  const [renewalResult, setRenewalResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [tab, setTab] = useState('overview')
  const [qrOpen, setQrOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [editPeriodOpen, setEditPeriodOpen] = useState(false)
  const [editPeriod, setEditPeriod] = useState(null)
  const [deletePeriodOpen, setDeletePeriodOpen] = useState(false)
  const [deletePeriod, setDeletePeriod] = useState(null)
  const [weightFormOpen, setWeightFormOpen] = useState(false)
  const [editingWeight, setEditingWeight] = useState(null)
  const [goalFormOpen, setGoalFormOpen] = useState(false)
  const [deleteWeightOpen, setDeleteWeightOpen] = useState(false)
  const [deleteWeight, setDeleteWeight] = useState(null)
  const [ptSurcharge, setPtSurcharge] = useState(0)
  const [ptToggleOpen, setPtToggleOpen] = useState(false)
  const [applyPtToCurrent, setApplyPtToCurrent] = useState(false)
  const [ptOverrideInput, setPtOverrideInput] = useState('')
  const [whatsAppLink, setWhatsAppLink] = useState('')
  const [selfLink, setSelfLink] = useState(null)
  const [selfLinkBusy, setSelfLinkBusy] = useState(false)
  const [selfLinkRevokeOpen, setSelfLinkRevokeOpen] = useState(false)

  const plans = useCollection('membershipPlans')
  const payments = useCollection('payments')
  const attendance = useCollection('attendance')
  const memberships = useCollection('memberships')
  const freezes = useCollection('membershipFreezes')
  const membersCol = useCollection('members')
  const weightRecords = useCollection('weightRecords')

  const reload = async () => {
    try {
      const data = await getById('members', id)
      setMember(data)
      setLoadError(null)
    } catch (e) {
      // reload() is fired from 12 places and is not awaited by them, so it must
      // never reject: an unhandled rejection here left the page spinner up
      // forever and reported a read failure as silence.
      setLoadError(e?.message || 'Could not load this member')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (member) {
      setPtOverrideInput(member.ptSurchargeOverride == null ? '' : String(member.ptSurchargeOverride))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.ptSurchargeOverride, member?.id])

  useEffect(() => {
    let active = true
    getPtSurcharge()
      .then((value) => {
        if (active) setPtSurcharge(value)
      })
      .catch(() => {
        // Kept at 0 (regular) on read failure; surfaced via the toggle path.
        if (active) setPtSurcharge(0)
      })
    return () => {
      active = false
    }
  }, [id])

  const handleRestore = async () => {
    if (!member) return
    setSubmitting(true)
    try {
      await restoreMember(member)
      toast.success('Member restored')
      await reload()
    } catch (e) {
      toast.error(e.message || 'Could not restore member')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateSelfLink = async () => {
    if (!member) return
    setSelfLinkBusy(true)
    try {
      const link = await ensureMemberLink({ memberId: id, memberName: member.name })
      setSelfLink(link)
      toast.success('Check-in link ready')
    } catch (e) {
      toast.error(e.message || 'Could not create the link')
    } finally {
      setSelfLinkBusy(false)
    }
  }

  const handleCopySelfLink = async () => {
    if (!selfLink?.token) return
    try {
      if (!navigator?.clipboard?.writeText) throw new Error('no clipboard')
      await navigator.clipboard.writeText(memberLinkUrl(selfLink.token))
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy. Select the link and copy it.')
    }
  }

  const handleRevokeSelfLink = async () => {
    setSelfLinkBusy(true)
    try {
      await revokeMemberLink(id)
      setSelfLink(null)
      setSelfLinkRevokeOpen(false)
      toast.success('Link revoked')
    } catch (e) {
      toast.error(e.message || 'Could not revoke the link')
    } finally {
      setSelfLinkBusy(false)
    }
  }

  useEffect(() => {
    let active = true
    getMemberLink(id)
      .then((link) => {
        if (active) setSelfLink(link)
      })
      .catch(() => {
        if (active) setSelfLink(null)
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    let active = true
    getWhatsAppLink()
      .then((link) => {
        if (active) setWhatsAppLink(link)
      })
      .catch(() => {
        if (active) setWhatsAppLink('')
      })
    return () => {
      active = false
    }
  }, [id])

  const plan = useMemo(() => planFor(member, plans.items), [member, plans.items])
  const memberPayments = useMemo(
    () => payments.items.filter((p) => p.memberId === id).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [payments.items, id]
  )
  const memberAttendance = useMemo(
    () =>
      attendance.items
        .filter((a) => a.memberId === id)
        .sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [attendance.items, id]
  )

  // Resolved from recorded membership periods first, so correcting a period's
  // dates is reflected here instead of the stale joinDate-derived value. This
  // also replaced a local copy of the derivation that fabricated an expiry from
  // the current time when joinDate was unparseable.
  const expiry = useMemo(
    () => getCurrentMembershipExpiry(member, plan, memberships.items, { timezone, freezes: freezes.items }),
    [member, plan, memberships.items, timezone, freezes.items]
  )

  const daysLeft = expiry ? getDaysRemaining(expiry, timezone) : null

  // Same derived status the members list shows: the stored `status` field is a
  // server-written cache and the projection functions are not deployed, so it is
  // missing on every member added since and stale after a renewal. The periods
  // are the authority here too (utils/memberStatus.js).
  const status = useMemo(
    () =>
      memberDisplayStatus({
        member,
        memberships: memberships.items,
        freezes: freezes.items,
        timezone,
      }),
    [member, memberships.items, timezone, freezes.items]
  )

  const memberMemberships = useMemo(
    () =>
      memberships.items
        .filter((m) => m.memberId === id)
        .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))),
    [memberships.items, id]
  )
  const latestMembershipId = memberMemberships[0]?.id

  // A period whose start date is still ahead means the member has already paid
  // for the next term (a renewal recorded in advance). Without this, the summary
  // showed only the current expiry and staff could not tell the next term was
  // already covered.
  const nextPeriod = useMemo(() => {
    const today = gymTodayKey(timezone)
    // `memberMemberships` is newest-first, so the LAST future period is the next one.
    return (
      memberMemberships.filter((m) => gymDayKey(m.startDate, timezone) > today).at(-1) ?? null
    )
  }, [memberMemberships, timezone])

  const memberWeightRecords = useMemo(
    () => (weightRecords.items || []).filter((r) => r && r.memberId === id),
    [weightRecords.items, id]
  )
  const weightProgress = useMemo(() => parseWeightHistory(memberWeightRecords), [memberWeightRecords])
  const chartData = useMemo(
    () =>
      weightProgress.chronological.map((r) => ({
        date: r.date,
        label: formatDate(r.date),
        weight: Number(r.weight),
      })),
    [weightProgress.chronological]
  )

  // Single source of truth: every figure on this page derives from the
  // finance ledger (periods + payments), never from stored snapshots.
  const ledger = useMemo(() => {
    if (!member) return null
    return computeMemberLedger({
      member,
      plans: plans.items,
      payments: payments.items,
      memberships: memberships.items,
      ptSurcharge,
      ptSurchargeOverride: member?.ptSurchargeOverride,
    })
  }, [member, plans.items, payments.items, memberships.items, ptSurcharge])

  // History rows, newest period first.
  const ledgerPeriodsDesc = useMemo(
    () =>
      ledger
        ? [...ledger.periods].sort((a, b) =>
            String(b.startDate?.toISOString?.() || b.startDate || '').localeCompare(
              String(a.startDate?.toISOString?.() || a.startDate || '')
            )
          )
        : [],
    [ledger]
  )

const canWrite = can('members.write')
  const canFinanceWrite = can('finance.write')
  // Removing a photo is narrower than replacing one: firestore.rules grants the
  // photo delete to owner/admin (members.delete), so a front desk must not be
  // shown a button that can only end in PERMISSION_DENIED.
  const canRemovePhoto = can('members.delete')
  // Archive/restore is the same owner/admin decision as a photo delete.
  const canArchive = can('members.delete')
  // Financial figures on this page are DERIVED from the payments collection.
  // firestore.rules gates payments reads on isFinance() (owner/admin) and App.jsx
  // routes every finance page behind finance.view, so front-desk and trainer get
  // an empty payments list rather than a redacted one. computeMemberLedger sums
  // payments with no denormalised fallback, which means for those roles every
  // period would compute as paid=0 and due=full price. That is not a disclosure
  // leak but it is wrong data presented as fact, so the figures are gated rather
  // than merely hidden. See MemberDetail.financeVisibility.test.jsx.
  const canFinanceView = can('finance.view')

  // Canonical PT charge for display: base plan price + applicable surcharge
  // (per-member override when set, otherwise the per-gym default) when the
  // member takes Personal Training. Derived from the SAME helper used by the
  // renewal modal and origin-period creation, so profile, dues and renewal can
  // never disagree.
  const ptCharge = useMemo(
    () =>
      getMembershipCharge({
        plan,
        isPT: Boolean(member?.isPT),
        ptSurcharge,
        ptSurchargeOverride: member?.ptSurchargeOverride,
      }),
    [plan, member, ptSurcharge]
  )

  const handleRenewed = (result) => {
    setRenewOpen(false)
    setRenewalResult(result)
    reload()
  }

  const handlePtToggle = async () => {
    if (!member) return
    setSubmitting(true)
    try {
      const next = !member.isPT
      await updateDocById('members', id, { isPT: next })
      await logAudit({
        action: 'update',
        entity: 'members',
        entityId: id,
        details: { name: member.name, isPT: next },
      })

      // Safe, intentional adjustment (opt-in only): when the owner explicitly
      // asks, re-price ONLY the current open membership period at the
      // PT-inclusive effective amount. Older periods and every payment record
      // are never rewritten.
      if (next && applyPtToCurrent) {
        const targetPeriodId = ledger?.targetMembershipId || latestMembershipId
        if (targetPeriodId) {
          await applyPTInclusivePriceToPeriod({
            periodId: targetPeriodId,
            memberId: id,
            isPT: true,
            ptSurcharge,
            ptSurchargeOverride: member.ptSurchargeOverride,
          })
        }
      }

      toast.success(next ? 'Personal Training enabled' : 'Personal Training disabled')
      setPtToggleOpen(false)
      setApplyPtToCurrent(false)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not update Personal Training status')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePtOverrideSave = async () => {
    if (!member) return
    setSubmitting(true)
    try {
      const parsed = ptSurchargeSchema.safeParse(ptOverrideInput)
      if (!parsed.success) {
        toast.error(parsed.error?.issues?.[0]?.message || 'Enter a valid PT surcharge override')
        return
      }
      const value = parsed.data
      await updateDocById('members', id, {
        ptSurchargeOverride: value,
      })
      await logAudit({
        action: 'update',
        entity: 'members',
        entityId: id,
        details: { name: member.name, ptSurchargeOverride: value },
      })
      toast.success('Member PT surcharge updated')
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not update PT surcharge override')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePtOverrideClear = async () => {
    if (!member) return
    setSubmitting(true)
    try {
      await updateDocById('members', id, { ptSurchargeOverride: null })
      await logAudit({
        action: 'update',
        entity: 'members',
        entityId: id,
        details: { name: member.name, ptSurchargeOverride: null },
      })
      toast.success('Using the gym default PT surcharge')
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not clear PT surcharge override')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpdate = async (values) => {
    setSubmitting(true)
    try {
      await updateDocById('members', id, { ...values, searchName: (values.name || '').toLowerCase() })
      await logAudit({ action: 'update', entity: 'members', entityId: id, details: { name: values.name } })
      toast.success('Member updated')
      setEditOpen(false)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not update member')
    } finally {
      setSubmitting(false)
    }
  }

  // The bytes live in memberPhotos/{memberId}; the member document only carries
  // the `hasPhoto` flag, written in the same commit as the bytes so a list can
  // skip the read entirely for members without a photo. The audit entry is the
  // only record that a photo was replaced.
  const handlePhoto = async () => {
    try {
      await logAudit({ action: 'update', entity: 'members', entityId: id, details: { photo: true } })
      toast.success('Photo updated')
      reload()
    } catch (e) {
      toast.error(e?.message || 'Could not update photo')
    }
  }
  // Removal toasts and clears the bytes itself, so the page only re-reads the
  // member (so `hasPhoto` stops claiming a photo) and records the audit entry.
  // The profile must not stay open on a face that no longer exists.
  const handlePhotoRemoved = () => {
    logAudit({ action: 'update', entity: 'members', entityId: id, details: { photo: false } })
      .catch((e) => console.error('Photo removal audit failed', e))
    reload()
  }

  const handlePayment = async (values) => {
    setSubmitting(true)
    try {
      await recordPayment({
        values,
        memberName: member?.name || '',
        planName:
          plans.items.find((p) => String(p.id) === String(values.planId))?.name ||
          plan?.name ||
          '',
        receiptPrefix: await requireReceiptPrefix(settings.receiptPrefix, 'MemberDetail'),
      })
      toast.success('Payment recorded')
      setPayOpen(false)
      // Membership status/expiry are never mutated here — reactivating an
      // expired membership is the Renewal flow's job, and mutating joinDate
      // on an ad-hoc payment corrupted the period timeline.
    } catch (e) {
      toast.error(e.message || 'Could not save payment')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditPeriod = async (values) => {
    setSubmitting(true)
    try {
      await editMembershipPeriod({
        periodId: editPeriod.id,
        memberId: id,
        patch: {
          planId: values.planId,
          planName: plans.items.find((p) => String(p.id) === String(values.planId))?.name || '',
          price: Number(values.price),
          startDate: values.startDate,
          expiryDate: values.expiryDate,
        },
      })
      toast.success('Membership period updated')
      setEditPeriodOpen(false)
      setEditPeriod(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not update period')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeletePeriod = async () => {
    setSubmitting(true)
    try {
      const result = await deleteMembershipPeriod({ periodId: deletePeriod.id, memberId: id })
      const count = result.affectedPayments.length
      toast.success(
        count > 0
          ? `Period deleted · ${count} payment${count > 1 ? 's' : ''} reallocated`
          : 'Membership period deleted'
      )
      setDeletePeriodOpen(false)
      setDeletePeriod(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not delete period')
    } finally {
      setSubmitting(false)
    }
  }

  const handleWeightSubmit = async (values) => {
    setSubmitting(true)
    try {
      if (editingWeight) {
        await updateWeightRecord(editingWeight.id, { weight: values.weight, date: values.date })
        toast.success('Measurement updated')
        setWeightFormOpen(false)
        setEditingWeight(null)
      } else {
        await addWeightRecord(id, { weight: values.weight, date: values.date })
        toast.success('Measurement added')
        setWeightFormOpen(false)
      }
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not save measurement')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteWeight = async () => {
    setSubmitting(true)
    try {
      await deleteWeightRecord(deleteWeight.id)
      toast.success('Measurement deleted')
      setDeleteWeightOpen(false)
      setDeleteWeight(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not delete measurement')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoalSubmit = async (values) => {
    setSubmitting(true)
    try {
      await setFitnessGoal(id, { fitnessGoal: values.fitnessGoal, targetWeight: values.targetWeight })
      toast.success('Fitness goal updated')
      setGoalFormOpen(false)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not update goal')
    } finally {
      setSubmitting(false)
    }
  }

  // Declared before the early returns below so the hook order stays stable across
  // the loading -> loaded transition.
  const tabs = [
    { key: 'overview', label: 'Overview' },
    // The payments tab is omitted entirely for roles that cannot read the
    // payments collection. Rendering it would show a "No payments yet" empty
    // state that is factually wrong rather than merely empty.
    ...(canFinanceView
      ? [{ key: 'payments', label: `Payments (${memberPayments.length})` }]
      : []),
    { key: 'attendance', label: `Attendance (${memberAttendance.length})` },
    { key: 'progress', label: `Progress (${weightProgress.chronological.length})` },
  ]

  // A tab withheld by role must not stay selected, or its content would keep
  // rendering for a role that is no longer offered it. Keyed on the visible keys
  // rather than the array itself, which is rebuilt every render and would
  // otherwise re-run this effect each time.
  const visibleTabKeys = tabs.map((t) => t.key).join(',')
  useEffect(() => {
    if (!visibleTabKeys.split(',').includes(tab)) setTab('overview')
  }, [tab, visibleTabKeys])

  if (loading) return <Spinner label="Loading member…" />
if (!member) {
    if (loadError) {
      return (
        <EmptyState
          title="Could not load this member"
          description={loadError}
          action={
            <div className="flex items-center gap-2">
              <Button
                onClick={() => {
                  setLoading(true)
                  reload()
                }}
              >
                Try again
              </Button>
              <Link to="/members">
                <Button variant="outline">Back to members</Button>
              </Link>
            </div>
          }
        />
      )
    }
    return (
      <EmptyState
        title="Member not found"
        description="This member may have been deleted."
        action={
          <Link to="/members">
            <Button variant="outline">Back to members</Button>
          </Link>
        }
      />
    )
  }

return (
    <div className="space-y-5">
      <Link to="/members" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
        <ArrowLeft size={16} /> Back to members
      </Link>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Profile card */}
        <Card className="lg:col-span-2 overflow-hidden">
          <div>
            {/* Identity band. The page opens on a face, a name and a status, so a
                staff member reads the right person at a glance instead of scanning
                a row of text. Kept to tints and one hairline, not a hero image. */}
            <div className="bg-gradient-to-br from-indigo-50 via-white to-indigo-100/60 px-4 pb-4 pt-4 dark:from-indigo-500/10 dark:via-slate-900 dark:to-indigo-500/5 sm:px-5 sm:pb-5 sm:pt-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10">
                    <MemberPhoto
                      member={member}
                      size="hero"
                      editable={canWrite}
                      removable={canRemovePhoto}
                      onUpload={handlePhoto}
                      onRemove={handlePhotoRemoved}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{member.name}</h2>
                      {member.archivedAt ? (
                        <StatusBadge status="archived" />
                      ) : (
                        status && <StatusBadge status={status} />
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
                      {/* A member without an email used to read "No email · 0300…",
                          which looks like a validation error on a profile header.
                          Both are real links now: on a phone, tapping the number
                          dials the member instead of making staff copy it. */}
                      {member.email && (
                        <a
                          href={`mailto:${member.email}`}
                          className="break-all underline-offset-2 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
                        >
                          {member.email}
                        </a>
                      )}
                      {member.email && member.phone && (
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                      )}
                      {member.phone && (
                        <a
                          href={telHref(member.phone)}
                          className="font-medium underline-offset-2 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
                        >
                          {member.phone}
                        </a>
                      )}
                      {!member.email && !member.phone && '—'}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] uppercase tracking-widest text-slate-400">
                      ID · {member.memberNo || '—'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {plan && <Badge tone="indigo">{plan.name}</Badge>}
                      {member.gender && <Badge tone="neutral">{member.gender}</Badge>}
                      {member.joinDate && (
                        <Badge tone="neutral">Joined {formatDate(member.joinDate)}</Badge>
                      )}
                    </div>
                  </div>
                </div>
                {/* Wraps: on a narrow window the four actions used to run past
                    the card edge, which clips them (the card is overflow-hidden). */}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  {canFinanceWrite && !member.archivedAt && (
                    <Button
                      variant="success"
                      size="sm"
                      disabled={!online}
                      title={online ? undefined : 'Unavailable while offline'}
                      onClick={() => setRenewOpen(true)}
                    >
                      <RefreshCcw size={14} /> Renew
                    </Button>
                  )}
                  {canWrite && !member.archivedAt && (
                    <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                      <Pencil size={14} /> Edit
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setQrOpen(true)}>
                    <QrCode size={14} /> Member card
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
                    <Share2 size={14} /> Share Summary
                  </Button>
                  {member.archivedAt && canArchive && (
                    <Button
                      variant="success"
                      size="sm"
                      disabled={submitting}
                      onClick={handleRestore}
                    >
                      <RotateCcw size={14} /> Restore member
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Body: the same tabs and panels, separated from the band by a
                hairline instead of another card. */}
            <div className="border-t border-slate-200/80 px-4 pt-4 dark:border-slate-800 sm:px-5">
              <Tabs tabs={tabs} active={tab} onChange={setTab} />
            </div>

            <div className="p-4 sm:p-5">
              {tab === 'overview' && (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Card>
                    <CardHeader title="Contact details" />
                    <CardBody className="space-y-2 text-sm">
                      <InfoRow label="Address" value={member.address} />
                      {member.fatherName && <InfoRow label="Father's name" value={member.fatherName} />}
                      <InfoRow label="Date of birth" value={formatDate(member.dob)} />
                      <InfoRow label="Emergency contact" value={member.emergencyName} />
                      <InfoRow
                        label="Emergency phone"
                        value={member.emergencyPhone}
                        href={telHref(member.emergencyPhone)}
                      />
                    </CardBody>
                  </Card>
                  <Card>
                    <CardHeader title="Membership" />
                    <CardBody className="space-y-2 text-sm">
                      <InfoRow label="Plan" value={plan?.name || 'No plan'} />
                      <InfoRow label="Started" value={formatDate(member.joinDate)} />
                      <InfoRow label="Expires" value={expiry ? formatDate(expiry) : '—'} />
                      <InfoRow
                        label="Time left"
                        value={
                          daysLeft === null
                            ? '—'
                            : daysLeft < 0
                              ? 'Expired'
                              : `${daysLeft} day${daysLeft === 1 ? '' : 's'}`
                        }
                      />
                    </CardBody>
                  </Card>
                  <Card className="sm:col-span-2">
                    <CardHeader
                      title="Personal Training"
                      subtitle="Member-level PT add-on charged on top of the membership plan"
                    />
                    <CardBody>
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <p className="text-sm text-slate-500 dark:text-slate-400">Status</p>
                          <Badge tone={member.isPT ? 'indigo' : 'neutral'}>
                            {member.isPT ? 'Personal Training' : 'Regular'}
                          </Badge>
                        </div>
                        {canWrite && (
                          <Button variant={member.isPT ? 'outline' : 'primary'} size="sm" onClick={() => setPtToggleOpen(true)}>
                            {member.isPT ? 'Disable PT' : 'Enable PT'}
                          </Button>
                        )}
                      </div>
                      {member.isPT && (
                        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/40">
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Plan price</p>
                            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                              {formatCurrency(ptCharge.base, settings.currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">PT surcharge</p>
                            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                              {formatCurrency(ptCharge.addon, settings.currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Total membership amount</p>
                            <p className="mt-1 text-lg font-bold text-indigo-600 dark:text-indigo-400">
                              {formatCurrency(ptCharge.total, settings.currency)}
                            </p>
                          </div>
                        </div>
                      )}
                      {canWrite && member.isPT && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/40">
                          <div>
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Member surcharge override</p>
                            <p className="text-xs text-slate-400">
                              {member.ptSurchargeOverride == null
                                ? `Uses gym default (${formatCurrency(ptSurcharge, settings.currency)}) — set a custom amount below, or 0 for free PT`
                                : `Custom · ${formatCurrency(member.ptSurchargeOverride, settings.currency)} (gym default ${formatCurrency(ptSurcharge, settings.currency)})`}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder={String(ptSurcharge)}
                              value={ptOverrideInput}
                              onChange={(e) => setPtOverrideInput(e.target.value)}
                              className="w-28"
                              aria-label="Member PT surcharge override"
                            />
                            <Button size="sm" onClick={handlePtOverrideSave} loading={submitting}>
                              Save
                            </Button>
                            {member.ptSurchargeOverride != null && (
                              <Button size="sm" variant="outline" onClick={handlePtOverrideClear} disabled={submitting}>
                                Reset
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </CardBody>
                  </Card>
                  {member.notes && (
                    <Card className="sm:col-span-2">
                      <CardHeader title="Notes" />
                      <CardBody>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{member.notes}</p>
                      </CardBody>
                    </Card>
                  )}
                </div>
              )}

              {tab === 'payments' && canFinanceView && (
                <div className="space-y-5">
                  {ledgerPeriodsDesc.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Membership history</h4>
                        <p className="mt-0.5 text-xs text-slate-400">
                          Each period keeps its own financial state — paying for one never clears another.
                        </p>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ledgerPeriodsDesc.map((p) => (
                          <div key={p.id || `implicit-${p.label}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                                {p.label}
                                {p.implicit && <Badge tone="neutral">Earlier · pre-records</Badge>}
                              </p>
                              <p className="text-xs text-slate-400">
                                {formatDate(p.startDate)} → {formatDate(p.expiryDate)}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 text-right">
                              <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {formatCurrency(p.price, settings.currency)}
                                </p>
                                <p className="text-xs text-slate-400">
                                  {formatCurrency(p.paid, settings.currency)} paid
                                  {p.due > 0 ? ` · ${formatCurrency(p.due, settings.currency)} due` : ' · Paid in full'}
                                </p>
                              </div>
                              <Badge tone={p.due > 0 ? 'warning' : 'success'}>
                                {PAYMENT_STATUS_LABELS[p.status] || (p.due > 0 ? 'Partial' : 'Paid')}
                              </Badge>
                              {!p.implicit && canFinanceWrite && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => { setEditPeriod(p); setEditPeriodOpen(true) }}
                                    disabled={!online}
                                    title={online ? undefined : 'Unavailable while offline'}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                                    aria-label="Edit period"
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setDeletePeriod(p); setDeletePeriodOpen(true) }}
                                    disabled={!online}
                                    title={online ? undefined : 'Unavailable while offline'}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                                    aria-label="Delete period"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                      {ledger.totals.due > 0 && (
                        <div className="flex items-center justify-between border-t border-slate-200 bg-amber-50/60 px-4 py-2.5 text-sm dark:border-slate-800 dark:bg-amber-500/5">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">Total outstanding</span>
                          <span className="font-bold text-rose-600">{formatCurrency(ledger.totals.due, settings.currency)}</span>
                        </div>
                      )}
                    </div>
                  )}

<div className="flex justify-end">
                    {/* finance.write, not members.write: the payments create rule
                        requires isFinance(), so members.write would have offered
                        front-desk a button that always fails permission checks. */}
                    {canFinanceWrite && (
                      <Button
                        size="sm"
                        disabled={!online}
                        title={online ? undefined : 'Unavailable while offline'}
                        onClick={() => setPayOpen(true)}
                      >
                        <Plus size={14} /> Record payment
                      </Button>
                    )}
                  </div>
                  {memberPayments.length === 0 ? (
                    <EmptyState icon={CreditCard} title="No payments yet" />
                  ) : (
                    <div className="table-stack overflow-x-auto">
                      <table className="w-full">
                        <thead className="border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="th">Date</th>
                            <th className="th">Amount</th>
                            <th className="th">Method</th>
                            <th className="th">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {memberPayments.map((p) => (
                            <tr key={p.id}>
                              <td className="td whitespace-nowrap" data-label="Date">
                                {formatDate(p.date)}
                              </td>
                              <td className="td font-semibold" data-label="Amount">
                                {formatCurrency(p.amount, settings.currency)}
                              </td>
                              <td className="td" data-label="Method">
                                {p.method}
                              </td>
                              <td className="td text-xs text-slate-400" data-label="Receipt">
                                {p.receiptNo || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {tab === 'attendance' && (
                <div className="overflow-hidden">
                  {canWrite && (
                    <div className="border-b border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/30">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-[12rem] flex-1">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                            <Link2 size={14} /> Member check-in link
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Send this link to the member&apos;s phone. They can check in and out from it.
                          </p>
                        </div>
                        {!selfLink && (
                          <Button
                            size="sm"
                            onClick={handleCreateSelfLink}
                            loading={selfLinkBusy}
                            disabled={!online}
                            title={online ? undefined : 'Unavailable while offline'}
                          >
                            Create link
                          </Button>
                        )}
                      </div>

                      {selfLink?.token && (
                        <div className="mt-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              readOnly
                              aria-label="Member check-in link"
                              className="min-w-[12rem] flex-1 text-xs"
                              value={memberLinkUrl(selfLink.token)}
                              onFocus={(e) => e.target.select()}
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={handleCopySelfLink}
                              disabled={!online}
                            >
                              <Copy size={14} /> Copy
                            </Button>
                            {!selfLinkRevokeOpen ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelfLinkRevokeOpen(true)}
                                disabled={!online}
                              >
                                Revoke
                              </Button>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={handleRevokeSelfLink}
                                  loading={selfLinkBusy}
                                >
                                  Confirm revoke
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setSelfLinkRevokeOpen(false)}
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {selfLinkRevokeOpen
                              ? 'The old link stops working immediately. Create a new one after this.'
                              : 'Anyone with this link can check this member in and out. Share it only with the member.'}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {memberAttendance.length === 0 ? (
                    <EmptyState icon={ScrollText} title="No attendance recorded" />
                  ) : (
                    <div className="table-stack overflow-x-auto">
                      <table className="w-full">
                        <thead className="border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="th">Date</th>
                            <th className="th">Check-in</th>
                            <th className="th">Check-out</th>
                            <th className="th">Time in gym</th>
                            <th className="th">Source</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {memberAttendance.slice(0, 20).map((a) => (
                            <tr key={a.id}>
                              <td className="td whitespace-nowrap" data-label="Date">
                                {formatDate(a.date)}
                              </td>
                              <td className="td whitespace-nowrap" data-label="Check-in">
                                {formatDateTime(a.checkIn)}
                              </td>
                              <td className="td whitespace-nowrap" data-label="Check-out">
                                {a.checkOut ? formatDateTime(a.checkOut) : isOpenSession(a) ? 'In gym' : '—'}
                              </td>
                              <td className="td whitespace-nowrap" data-label="Time in gym">
                                {formatDuration(sessionDurationMs(a, new Date()))}
                              </td>
                              <td className="td" data-label="Source">
                                <Badge tone={a.source === 'qr' || a.source === 'kiosk' ? 'indigo' : 'neutral'}>
                                  {attendanceSourceLabel(a.source)}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {tab === 'progress' && (
                <div className="space-y-5">
                  {/* Fitness goal */}
                  <Card>
                    <CardHeader
                      title="Fitness goal"
                      subtitle={member.fitnessGoal ? `Focusing on ${member.fitnessGoal}` : 'No goal set for this member'}
                      actions={
                        canWrite && (
                          <Button variant="outline" size="sm" onClick={() => setGoalFormOpen(true)}>
                            <Pencil size={14} /> {member.fitnessGoal ? 'Edit goal' : 'Set goal'}
                          </Button>
                        )
                      }
                    />
                    <CardBody>
                      {member.fitnessGoal ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <Badge tone="indigo">{member.fitnessGoal}</Badge>
                          {member.targetWeight ? (
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                              Target weight: <span className="font-semibold text-slate-700 dark:text-slate-200">{member.targetWeight} kg</span>
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-400">Goal not set.</p>
                      )}
                    </CardBody>
                  </Card>

                  {/* Weight summary */}
                  <Card>
                    <CardHeader
                      title="Weight summary"
                      subtitle="Based on recorded measurements, newest one is the current weight"
                      actions={
                        canWrite && (
                          <Button size="sm" onClick={() => { setEditingWeight(null); setWeightFormOpen(true) }}>
                            <Plus size={14} /> Add measurement
                          </Button>
                        )
                      }
                    />
                    <CardBody>
                      {weightProgress.chronological.length === 0 ? (
                        <EmptyState icon={LineChartIcon} title="No weight measurements yet" />
                      ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                          <WeightStat label="Starting weight" value={`${formatNumber(weightProgress.starting.weight)} kg`} />
                          <WeightStat label="Current weight" value={`${formatNumber(weightProgress.current.weight)} kg`} />
                          {member.targetWeight ? (
                            <WeightStat label="Target weight" value={`${formatNumber(member.targetWeight)} kg`} />
                          ) : (
                            <WeightStat label="Target weight" value="—" muted />
                          )}
                          <WeightStat
                            label="Change from start"
                            value={`${signNumber(weightProgress.change)} ${formatNumber(Math.abs(weightProgress.change))}`}
                            tone={weightProgress.change < 0 ? 'down' : weightProgress.change > 0 ? 'up' : 'neutral'}
                          />
                        </div>
                      )}
                    </CardBody>
                  </Card>

                  {/* Chart */}
                  {chartData.length > 1 && (
                    <Card>
                      <CardHeader title="Weight progress" />
                      <CardBody>
                        <WeightProgressChart data={chartData} />
                      </CardBody>
                    </Card>
                  )}

                  {/* History */}
                  {weightProgress.chronological.length > 0 && (
                    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Weight history</h4>
                        <p className="text-xs text-slate-400">Oldest → newest</p>
                      </div>
                      <div className="table-stack overflow-x-auto">
                        <table className="w-full">
                          <thead className="border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="th">Date</th>
                              <th className="th">Weight</th>
                              {canWrite && <th className="th" />}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {weightProgress.chronological.map((r) => (
                              <tr key={r.id}>
                                <td className="td whitespace-nowrap" data-label="Date">
                                  {formatDate(r.date)}
                                </td>
                                <td className="td font-semibold" data-label="Weight">
                                  {formatNumber(r.weight)} kg
                                </td>
                                {canWrite && (
                                  <td className="td" data-actions>
                                    <div className="flex justify-end gap-1">
                                      <button
                                        type="button"
                                        onClick={() => { setEditingWeight(r); setWeightFormOpen(true) }}
                                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                                        aria-label="Edit measurement"
                                      >
                                        <Pencil size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => { setDeleteWeight(r); setDeleteWeightOpen(true) }}
                                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                                        aria-label="Delete measurement"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Sidebar */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Membership summary" />
            <CardBody className="space-y-4">
              <div className="rounded-xl bg-gradient-to-br from-indigo-400 to-indigo-600 p-5 text-[#0b0d06]">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Plan</p>
                <p className="mt-1 text-xl font-bold">{plan?.name || 'No active plan'}</p>
                {plan && (
                  <p className="mt-2 text-sm text-white/75">
                    {formatCurrency(plan.price, settings.currency)} · {plan.durationDays} days
                  </p>
                )}
                <div className="mt-4 flex items-center justify-between text-sm">
                  <span>Expires</span>
                  <span className="font-semibold">{expiry ? formatDate(expiry) : '—'}</span>
                </div>
                {nextPeriod && (
                  <div className="mt-1 flex items-center justify-between text-sm">
                    <span>Next period</span>
                    <span className="font-semibold">
                      Starts {formatDate(nextPeriod.startDate)}
                    </span>
                  </div>
                )}
                {ledger && canFinanceView && (ledger.totals.billed > 0 || ledger.periods.length > 0) && (
                  <>
                    <div className="mt-1 flex items-center justify-between text-sm">
                      <span>Amount paid</span>
                      <span className="font-semibold">{formatCurrency(ledger.totals.paid, settings.currency)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-sm">
                      <span>Due (all periods)</span>
                      <span className="font-semibold">
                        {ledger.totals.due === 0
                          ? 'Paid in full'
                          : formatCurrency(ledger.totals.due, settings.currency)}
                      </span>
                    </div>
                  </>
                )}
              </div>
{canFinanceWrite && (
                <Button
                  className="w-full"
                  disabled={!online}
                  title={online ? undefined : 'Unavailable while offline'}
                  onClick={() => setPayOpen(true)}
                >
                  <CreditCard size={16} /> Record payment
                </Button>
              )}
              {canFinanceWrite && (
                <Button
                  variant="success"
                  className="w-full"
                  disabled={!online}
                  title={online ? undefined : 'Unavailable while offline'}
                  onClick={() => setRenewOpen(true)}
                >
                  <RefreshCcw size={16} /> Renew membership
                </Button>
              )}
              {expiry && daysLeft !== null && daysLeft <= 7 && (
                <WhatsAppReminderButton
                  className="w-full"
                  memberName={member.name}
                  gymName={settings.gymName}
                  planName={plan?.name}
                  expiryDate={expiry}
                  phone={member.phone}
                />
              )}
              {canWrite && (
                <WhatsAppGroupButton
                  link={whatsAppLink}
                  memberName={member.name}
                  phone={member.phone}
                  gymName={settings.gymName}
                  className="w-full"
                />
              )}
              <Link to="/payments">
                <Button variant="outline" className="w-full">
                  Go to payments
                </Button>
              </Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Member card (QR)" />
            <CardBody className="flex flex-col items-center gap-3 text-center">
              <QRCodeSVG value={member.id} size={140} fgColor="#0f172a" className="rounded-lg" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scan at the front desk to check in instantly.
              </p>
              <Button variant="outline" size="sm" onClick={() => setQrOpen(true)}>
                <Printer size={14} /> View &amp; print
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>

      <MemberForm
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initial={member}
        plans={plans.items}
        submitting={submitting}
        onSubmit={handleUpdate}
      />

      <PaymentForm
        open={payOpen}
        onClose={() => setPayOpen(false)}
        members={membersCol.items}
        plans={plans.items}
        payments={payments.items}
        memberships={memberships.items}
        submitting={submitting}
        onSubmit={handlePayment}
        ptSurcharge={ptSurcharge}
        initial={{
          memberId: member.id,
          membershipId: ledger?.targetMembershipId || latestMembershipId || '',
          planId: member.membershipPlanId || '',
        }}
      />

      <RenewalModal
        open={renewOpen}
        onClose={() => setRenewOpen(false)}
        member={member}
        currentPlan={plan}
currentExpiry={expiry}
        plans={plans.items}
        payments={payments.items}
        memberships={memberships.items}
        freezes={freezes.items}
        onRenewed={handleRenewed}
        ptSurcharge={ptSurcharge}
      />

      <ReceiptModal
        open={Boolean(renewalResult)}
        onClose={() => setRenewalResult(null)}
        payment={renewalResult?.payment}
        member={member}
        plan={renewalResult ? plans.items.find((p) => String(p.id) === String(renewalResult.membership.planId)) || null : null}
        summary={
          renewalResult
            ? {
                planAmount: renewalResult.membership.price,
                totalPaid: renewalResult.membership.amountPaid,
                dueAmount: renewalResult.membership.amountDue,
                paidInFull: renewalResult.membership.amountDue === 0,
              }
            : null
        }
        settings={settings}
      />

      <ShareSummaryModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        member={member}
        plan={plan}
        expiry={expiry}
        ptCharge={ptCharge}
        ledger={ledger}
        settings={settings}
        whatsAppLink={whatsAppLink}
      />

      <MembershipPeriodForm
        open={editPeriodOpen}
        onClose={() => { setEditPeriodOpen(false); setEditPeriod(null) }}
        period={editPeriod}
        plans={plans.items}
        memberships={memberships.items}
        submitting={submitting}
        onSubmit={handleEditPeriod}
      />

      <DeletePeriodConfirm
        open={deletePeriodOpen}
        onClose={() => { setDeletePeriodOpen(false); setDeletePeriod(null) }}
        period={deletePeriod}
        payments={payments.items}
        submitting={submitting}
        onConfirm={handleDeletePeriod}
      />

      <WeightForm
        open={weightFormOpen}
        onClose={() => { setWeightFormOpen(false); setEditingWeight(null) }}
        initial={editingWeight}
        submitting={submitting}
        onSubmit={handleWeightSubmit}
      />

      <FitnessGoalForm
        open={goalFormOpen}
        onClose={() => setGoalFormOpen(false)}
        initial={member}
        submitting={submitting}
        onSubmit={handleGoalSubmit}
      />

      <ConfirmDialog
        open={deleteWeightOpen}
        onCancel={() => { setDeleteWeightOpen(false); setDeleteWeight(null) }}
        title="Delete measurement"
        message={`Delete the ${deleteWeight ? `${formatNumber(deleteWeight.weight)} kg measurement from ${formatDate(deleteWeight.date)}` : 'weight measurement'}? Other entries and member data are not affected.`}
        confirmLabel="Delete"
        danger
        loading={submitting}
        onConfirm={handleDeleteWeight}
      />

      <ConfirmDialog
        open={ptToggleOpen}
        onCancel={() => { setPtToggleOpen(false); setApplyPtToCurrent(false) }}
        title={member?.isPT ? 'Disable Personal Training?' : 'Enable Personal Training?'}
        message={
          member?.isPT
            ? `Disabling PT means ${member?.name} will be charged the regular plan price only from the next renewal. Existing payment records and past periods are never changed.`
            : `Enabling PT means ${member?.name} will be charged the plan price plus the applicable PT surcharge. Existing payment records and past periods are never changed.`
        }
        confirmLabel={member?.isPT ? 'Disable PT' : 'Enable PT'}
        loading={submitting}
        onConfirm={handlePtToggle}
      >
        {!member?.isPT && canFinanceView && (ledger?.targetMembershipId || latestMembershipId) && ledger?.totals.due > 0 && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <label className="flex cursor-pointer items-start gap-2 text-sm text-indigo-900 dark:text-indigo-200">
              <input
                type="checkbox"
                checked={applyPtToCurrent}
                onChange={(e) => setApplyPtToCurrent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                <span className="font-medium">
                  Apply PT pricing to the current unpaid period now ({formatCurrency(ptCharge.total, settings.currency)})
                </span>
                <span className="mt-0.5 block text-xs text-indigo-600/80 dark:text-indigo-300/80">
                  Re-prices ONLY this period — its remaining due becomes the PT-inclusive total. Older periods and
                  every payment record stay untouched.
                </span>
              </span>
            </label>
          </div>
        )}
      </ConfirmDialog>

      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setQrOpen(false)} />
          <div className="relative z-10 w-full max-w-sm animate-scale-in rounded-xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <MembershipCard member={member} plan={plan} expiry={expiry} settings={settings} />
            <Button size="sm" onClick={() => window.print()} className="mt-4 w-full">
              <Printer size={14} /> Print card
            </Button>
          </div>
        </div>
      )}

      {qrOpen &&
        createPortal(
          <div id="print-membership-card" className="print-membership-card" aria-hidden="true">
            <MembershipCard member={member} plan={plan} expiry={expiry} settings={settings} />
          </div>,
          document.body
        )}
    </div>
  )
}

function planFor(member, plans) {
  return plans.find((p) => String(p.id) === String(member?.membershipPlanId)) || null
}

/** `+977 (98) 0123-456` becomes `tel:+977980123456`; no digits, no link. */
function telHref(phone) {
  const digits = String(phone || '').replace(/[^\d+]/g, '')
  return digits ? `tel:${digits}` : undefined
}

function InfoRow({ label, value, href }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-slate-400">{label}</span>
      {href ? (
        <a
          href={href}
          className="text-right font-medium text-slate-700 underline-offset-2 hover:text-indigo-600 hover:underline dark:text-slate-200 dark:hover:text-indigo-400"
        >
          {value || '—'}
        </a>
      ) : (
        <span className="text-right font-medium text-slate-700 dark:text-slate-200">
          {value || '—'}
        </span>
      )}
    </div>
  )
}

function WeightStat({ label, value, tone = 'neutral', muted = false }) {
  const tones = {
    neutral: 'text-slate-900 dark:text-slate-100',
    up: 'text-emerald-600 dark:text-emerald-400',
    down: 'text-rose-600 dark:text-rose-400',
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1.5 text-xl font-bold ${muted ? 'text-slate-300 dark:text-slate-600' : tones[tone]}`}>{value}</p>
    </div>
  )
}

function formatNumber(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n % 1 === 0 ? String(n) : n.toFixed(1)
}

function signNumber(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  if (n > 0) return '+'
  if (n < 0) return '−'
  return '0'
}
