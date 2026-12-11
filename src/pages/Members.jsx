import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, Eye, Pencil, Plus, RotateCcw, Trash2, UserPlus } from 'lucide-react'
import { usePaginatedCollection, useCollection } from '@/hooks/useFirestore'
import { createDoc, listAll, removeDoc, updateDocById } from '@/services/firestore'
import { archiveMember, restoreMember } from '@/services/memberArchive'
import { recordPayment } from '@/services/payments'
import { requireReceiptPrefix } from '@/services/receiptPrefixGuard'
import { logAudit } from '@/services/audit'
import { requestReprojection } from '@/services/projection'
import { getWhatsAppLink, openWhatsAppGroupInvite } from '@/services/whatsappGroup'
import { getPtSurcharge } from '@/services/pt'
import { getMembershipCharge } from '@/utils/pt'
import { exportMembersToCsv } from '@/services/export'
import { MEMBER_STATUS_FILTERS } from '@/utils/constants'
import { memberDisplayStatus } from '@/utils/memberStatus'
import { activeMembers, isArchived } from '@/utils/memberArchive'
import { memberSearchName } from '@/utils/memberSearch'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'
import { MemberForm } from '@/components/common/MemberForm'
import { PaymentForm } from '@/components/common/PaymentForm'
import { Modal } from '@/components/ui/Modal'
import { MemberPhoto } from '@/components/common/MemberPhoto'
import { CSVExportButton } from '@/components/common/CSVExportButton'
import { PageHeader } from '@/components/layout/PageHeader'
import { SearchInput } from '@/components/ui/SearchInput'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import { Badge, FrozenBadge, StatusBadge } from '@/components/ui/Badge'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadErrorState } from '@/components/ui/LoadErrorState'
import { Pagination } from '@/components/ui/Pagination'
import { TableSkeleton } from '@/components/ui/Skeleton'
import { formatCurrency, formatDate } from '@/utils/formatters'
import { addDaysToKey, gymTodayKey } from '@/utils/gymTime'

export default function Members() {
  const { can } = useAuth()
  const { settings, timezone } = useSettings()
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [archiving, setArchiving] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [whatsAppLink, setWhatsAppLink] = useState('')
  const [pendingInvite, setPendingInvite] = useState(null)
  // Set right after a member is created: offers the first payment in place so
  // staff never have to search for the member they just added.
  const [firstPayment, setFirstPayment] = useState(null)
  const [firstPaymentTarget, setFirstPaymentTarget] = useState(null)
  const whatsAppLinkRef = useRef('')
  const ptSurchargeRef = useRef(0)

  useEffect(() => {
    let active = true
    getWhatsAppLink()
      .then((link) => {
        if (!active) return
        setWhatsAppLink(link)
        whatsAppLinkRef.current = link
      })
      .catch(() => {
        if (active) whatsAppLinkRef.current = ''
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    getPtSurcharge()
      .then((value) => {
        if (active) ptSurchargeRef.current = Number(value) || 0
      })
      .catch(() => {
        if (active) ptSurchargeRef.current = 0
      })
    return () => {
      active = false
    }
  }, [])

  const handleWhatsAppInvite = async () => {
    const result = await openWhatsAppGroupInvite({
      memberName: pendingInvite?.name || pendingInvite || '',
      phone: pendingInvite?.phone || '',
      link: whatsAppLink || whatsAppLinkRef.current,
      gymName: settings.gymName,
    })
    setPendingInvite(null)
    if (!result.ok) {
      toast.error(result.reason || 'Could not open WhatsApp. Share the invite link from Settings.')
      if (result.fallbackCopy) {
        try {
          await navigator.clipboard?.writeText(result.fallbackCopy)
          toast.success('Invite link copied to clipboard')
        } catch {
          // No clipboard — the error toast above is the fallback.
        }
      }
    } else if (result.copied) {
      toast.success('Invite link copied to clipboard')
    }
  }

  const plans = useCollection('membershipPlans')
  const planMap = Object.fromEntries(plans.items.map((p) => [p.id, p]))

  // The status shown to staff is DERIVED from the membership periods, not read
  // from the stored `status` field. That field is a server-written cache and the
  // projection functions are not deployed, so a member added today has no status
  // at all (badge "—", missing from the Active filter) and a renewed member keeps
  // yesterday's. The periods are what a renewal actually writes, so the same pure
  // engine the server writer uses runs over them here.
  const memberships = useCollection('memberships')
  const freezes = useCollection('membershipFreezes')

// `frozen` is a projection FLAG, not a status, so it filters on `isFrozen`
  // rather than `status`. Every entry in MEMBER_STATUS_FILTERS carries its own
  // field/op/value, so the query is built from the selected option rather than
  // from the raw filter string — otherwise 'frozen' would be sent to the server
  // as `status == 'frozen'`, which cannot match anything.
  //
  // The filter stays server-side on purpose. The list is paginated, so filtering
  // the loaded page in JS would report "no frozen members" whenever the first page
  // of 20 happened to contain none, which is worse than not offering the filter.
  const activeStatusFilter = status === 'all' ? null : MEMBER_STATUS_FILTERS.find((f) => f.value === status) ?? null

// `frozen` is a stored FLAG, so it stays a server-side query. The currency
  // filters (active/expiring/expired) are derived, so they cannot be: the stored
  // field may be absent or stale. Those are applied to the loaded rows below.
  const statusFilterValue = activeStatusFilter && activeStatusFilter.value !== 'frozen'
    ? activeStatusFilter.value
    : null

  const {
    items: members,
    loading,
    error,
    hasMore,
    loadMore,
    reload,
  } = usePaginatedCollection('members', {
    pageSize: 20,
    orderField: 'searchName',
    direction: 'asc',
    filters: activeStatusFilter && !statusFilterValue
      ? [
          {
            field: activeStatusFilter.field ?? 'status',
            op: activeStatusFilter.op ?? '==',
            value: 'filterValue' in activeStatusFilter ? activeStatusFilter.filterValue : activeStatusFilter.value,
          },
        ]
      : [],
    search: search.trim() ? { field: 'searchName', value: search.trim().toLowerCase() } : null,
  })

  const statusById = useMemo(() => {
    const map = {}
    for (const member of members) {
      map[member.id] = memberDisplayStatus({
        member,
        memberships: memberships.items,
        freezes: freezes.items,
        timezone,
      })
    }
    return map
  }, [members, memberships.items, freezes.items, timezone])

  const archivedOnly = status === 'archived'
  const visibleMembers = useMemo(() => {
    if (archivedOnly) return members.filter(isArchived)
    const live = activeMembers(members)
    return statusFilterValue ? live.filter((member) => statusById[member.id] === statusFilterValue) : live
  }, [members, statusById, statusFilterValue, archivedOnly])

  // Because the currency filters run on the loaded rows, a page can legitimately
  // come back with no matches while matching members sit further down the
  // collection. Keep pulling pages (bounded) rather than telling staff their gym
  // has no active members.
  const autoPagesRef = useRef(0)
  useEffect(() => {
    autoPagesRef.current = 0
  }, [statusFilterValue, search])

  useEffect(() => {
    if ((!statusFilterValue && !archivedOnly) || loading || !hasMore) return
    if (visibleMembers.length >= 20 || autoPagesRef.current >= 10) return
    autoPagesRef.current += 1
    loadMore()
  }, [statusFilterValue, archivedOnly, visibleMembers.length, loading, hasMore, loadMore])

  const canWrite = can('members.write')
  const canDelete = can('members.delete')

  const handleSubmit = async (values) => {
    setSubmitting(true)
    try {
      const payload = {
        ...values,
        searchName: memberSearchName(values.name),
        email: values.email || '',
        dob: values.dob || '',
        address: values.address || '',
        fatherName: values.fatherName || '',
        emergencyName: values.emergencyName || '',
        emergencyPhone: values.emergencyPhone || '',
        notes: values.notes || '',
        joinDate: values.joinDate || '',
        membershipPlanId: values.membershipPlanId || '',
      }
      if (editing) {
        await updateDocById('members', editing.id, payload)
        await logAudit({ action: 'update', entity: 'members', entityId: editing.id, details: { name: payload.name } })
        toast.success('Member updated')
      } else {
        const id = await createDoc('members', { ...payload, memberUid: '', photoUrl: '' })
        await logAudit({ action: 'create', entity: 'members', entityId: id, details: { name: payload.name } })

        // Every membership period is a first-class record. When a new member
        // starts on a plan, create their origin period so dues, history and
        // renewals all account through the same ledger from day one.
        let originPeriodFailed = false
        let firstPaymentReady = null
        const originPlan = planMap[payload.membershipPlanId]
        if (originPlan) {
          const start = payload.joinDate || gymTodayKey(timezone)
          const duration = Number(originPlan.durationDays)
          const expiry =
            Number.isFinite(duration) && duration > 0 ? addDaysToKey(start, duration) : ''
          const originCharge = getMembershipCharge({
            plan: originPlan,
            isPT: Boolean(payload.isPT),
            ptSurcharge: ptSurchargeRef.current,
            ptSurchargeOverride: payload.ptSurchargeOverride,
          })
          const originPeriod = {
            memberId: id,
            planId: originPlan.id,
            planName: originPlan.name,
            startDate: start,
            expiryDate: expiry,
            price: originCharge.total,
            basePrice: originCharge.base,
            ptSurcharge: originCharge.addon,
            isPT: Boolean(payload.isPT),
            amountPaid: 0,
            amountDue: originCharge.total,
            paymentStatus: 'due',
            paymentId: null,
            receiptNo: null,
            note: 'Initial membership',
          }
          try {
            const periodId = await createDoc('memberships', originPeriod)
            firstPaymentReady = {
              member: { id, ...payload, memberUid: '', photoUrl: '' },
              period: { id: periodId, ...originPeriod },
              amount: originCharge.total,
              planName: originPlan.name,
            }
            await logAudit({
              action: 'create',
              entity: 'memberships',
              entityId: null,
              details: { member: payload.name, originPeriod: true, price: originCharge.total },
            })
            // The origin period is authoritative, so the member's projection is
            // now stale. Ask the server to derive it rather than writing status
            // from this form — a new member must not be hand-labelled 'active'.
            await requestReprojection(id)
          } catch (periodError) {
            // Member creation must not fail because period creation was not
            // permitted (e.g. front-desk role); finance roles can backfill.
            // This is not an edge case though - firestore.rules does not grant
            // memberships create to front-desk, so every member added by that
            // role lands here. Say so, or staff believe the member has a
            // priced membership record when in fact none was written.
            console.error('Could not create origin membership period:', periodError)
            originPeriodFailed = true
          }
        }

        toast.success('Member added')
        if (originPeriodFailed) {
          toast.info(
            'Member added, but their first membership period could not be created (your role may not allow it). Ask an owner or admin to backfill it from Settings › Rebuild membership periods.'
          )
        }

        // The first payment offer wins the screen; the WhatsApp invite is still
        // one tap away on the member's own page.
        if (firstPaymentReady) {
          setFirstPayment(firstPaymentReady)
        } else if (whatsAppLinkRef.current) {
          // Optional, non-blocking: if this gym has a WhatsApp group invite
          // link, offer to invite the newly added member. Member creation is
          // already committed and never depends on WhatsApp, so this is purely
          // a convenience the owner can skip.
          setPendingInvite({ name: payload.name, phone: payload.phone || '' })
        }
      }
      setFormOpen(false)
      setEditing(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not save member')
    } finally {
      setSubmitting(false)
    }
  }

  // First payment for a member who was just created. The period and the amount
  // come straight from the form, so the payment form opens pre-filled.
  const handleFirstPayment = async (values) => {
    setSubmitting(true)
    try {
      await recordPayment({
        values,
        memberName: firstPaymentTarget?.member?.name || '',
        planName: firstPaymentTarget?.period?.planName || '',
        receiptPrefix: await requireReceiptPrefix(settings.receiptPrefix, 'Members'),
      })
      toast.success('First payment recorded')
      setFirstPaymentTarget(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not save payment')
    } finally {
      setSubmitting(false)
    }
  }

  const handleArchive = async () => {
    if (!archiving) return
    setSubmitting(true)
    try {
      await archiveMember(archiving)
      toast.success(`${archiving.name} marked as left`)
      setArchiving(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not archive member')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRestore = async (member) => {
    setSubmitting(true)
    try {
      await restoreMember(member)
      toast.success(`${member.name} restored`)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not restore member')
    } finally {
      setSubmitting(false)
    }
  }

  // The only delete path left, and it is deliberately hard to reach: a member
  // must be archived first and the Left filter must be open. Used for a
  // duplicate created by mistake, not for a member who simply left.
  const handlePermanentDelete = async () => {
    if (!deleting) return
    setSubmitting(true)
    try {
      // A receipt or a period is a financial record. Deleting the person behind
      // it would leave money with no owner, so those members stay archived.
      // Only a duplicate with no history can be removed for good.
      const [linkedPayments, linkedPeriods] = await Promise.all([
        listAll('payments', { where: { field: 'memberId', value: deleting.id }, limit: 1 }),
        listAll('memberships', { where: { field: 'memberId', value: deleting.id }, limit: 1 }),
      ])
      if (linkedPayments.length > 0 || linkedPeriods.length > 0) {
        toast.error(
          linkedPayments.length > 0
            ? 'This member has payment history. Keep them archived.'
            : 'This member has membership history. Keep them archived.'
        )
        setDeleting(null)
        return
      }
      await removeDoc('members', deleting.id)
      await logAudit({
        action: 'delete',
        entity: 'members',
        entityId: deleting.id,
        details: { name: deleting.name },
      })
      toast.success('Member deleted permanently')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(e.message || 'Could not delete member')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Members"
        subtitle={`${visibleMembers.length} shown${hasMore ? ' · more available' : ''}`}
        actions={
          <>
            {canWrite && (
              <Button
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                <Plus size={16} /> Add member
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search members…"
          className="w-full sm:w-72"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="all">All statuses</option>
          {MEMBER_STATUS_FILTERS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
          <option value="archived">Left (archived)</option>
        </Select>
        <div className="ml-auto">
          <CSVExportButton
            onExport={() =>
              exportMembersToCsv(
                visibleMembers.map((m) => ({ ...m, planName: planMap[m.membershipPlanId]?.name })),
                settings
              )
            }
          />
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : error ? (
          <LoadErrorState label="members" message={error} onRetry={reload} />
        ) : visibleMembers.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No members found"
            description={
              archivedOnly
                ? 'Members you mark as left appear here. Their history is kept.'
                : search || status !== 'all'
                  ? 'Try adjusting your search or filters.'
                  : 'Add your first member to get started.'
            }
            action={
              canWrite ? (
                <Button
                  onClick={() => {
                    setEditing(null)
                    setFormOpen(true)
                  }}
                >
                  <Plus size={16} /> Add member
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="table-stack overflow-x-auto">
              <table className="w-full">
                <thead className="border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="th">Member</th>
                    <th className="th hidden md:table-cell">Phone</th>
                    <th className="th hidden lg:table-cell">Plan</th>
                    <th className="th">Status</th>
                    <th className="th hidden sm:table-cell">Joined</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleMembers.map((member) => (
                    <tr key={member.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="td" data-primary>
                        <Link to={`/members/${member.id}`} className="flex items-center gap-3">
                          <MemberPhoto member={member} size="sm" />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1 truncate font-medium text-slate-900 dark:text-slate-100">
                              <span className="truncate">{member.name}</span>
                              {member.isPT && <Badge tone="indigo" className="shrink-0 px-1.5 py-0 text-[10px]">PT</Badge>}
                            </p>
                            <p className="truncate text-xs text-slate-400">
                              {member.email || member.memberNo || '—'}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className="td hidden whitespace-nowrap md:table-cell" data-label="Phone">
                        {member.phone || '—'}
                      </td>
                      <td className="td hidden lg:table-cell" data-label="Plan">
                        {planMap[member.membershipPlanId] ? (
                          <Badge tone="indigo">{planMap[member.membershipPlanId].name}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="td" data-label="Status">
                        {/* Currency and freezing are orthogonal, so they are two
                            badges rather than one status: a member can be
                            "Expiring Soon" AND frozen, and showing only one of
                            those would hide the other. */}
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={isArchived(member) ? 'archived' : statusById[member.id]} />
                          {!isArchived(member) && (
                            <FrozenBadge isFrozen={member.isFrozen} freezeUntil={member.freezeUntil} />
                          )}
                        </div>
                      </td>
                      <td className="td hidden whitespace-nowrap sm:table-cell" data-label="Joined">
                        {formatDate(member.joinDate)}
                      </td>
                      <td className="td" data-actions>
                        <div className="flex items-center justify-end gap-1">
                          <Link to={`/members/${member.id}`}>
                            <Button variant="ghost" size="icon" title="View">
                              <Eye size={16} />
                            </Button>
                          </Link>
                          {canWrite && !isArchived(member) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Edit"
                              onClick={() => {
                                setEditing(member)
                                setFormOpen(true)
                              }}
                            >
                              <Pencil size={16} />
                            </Button>
                          )}
                          {canDelete && !isArchived(member) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Mark as left"
                              onClick={() => setArchiving(member)}
                            >
                              <Archive size={16} />
                            </Button>
                          )}
                          {canDelete && isArchived(member) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Restore member"
                              disabled={submitting}
                              onClick={() => handleRestore(member)}
                            >
                              <RotateCcw size={16} />
                            </Button>
                          )}
                          {canDelete && archivedOnly && isArchived(member) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                              title="Delete permanently"
                              onClick={() => setDeleting(member)}
                            >
                              <Trash2 size={16} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination hasMore={hasMore} loading={loading} onLoadMore={loadMore} showing={visibleMembers.length} />
          </>
        )}
      </div>

      <MemberForm
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        initial={editing}
        plans={plans.items}
        submitting={submitting}
        onSubmit={handleSubmit}
      />

      <Modal
        open={Boolean(firstPayment) && !firstPaymentTarget}
        onClose={() => setFirstPayment(null)}
        size="sm"
        title="Member added"
        subtitle={
          firstPayment
            ? `${firstPayment.member.name} is on the ${firstPayment.planName} plan.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFirstPayment(null)}>
              Later
            </Button>
            <Button
              onClick={() => {
                setFirstPaymentTarget(firstPayment)
                setFirstPayment(null)
              }}
            >
              Record payment
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Take the first payment now, while the member is still in front of you. The amount is
            already filled in.
          </p>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              First payment due
            </span>
            <span className="font-display text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(firstPayment?.amount || 0, settings.currency)}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose Later and the amount stays in Outstanding Dues on the dashboard.
          </p>
        </div>
      </Modal>

      <PaymentForm
        open={Boolean(firstPaymentTarget)}
        onClose={() => setFirstPaymentTarget(null)}
        members={[
          ...members.filter((m) => m.id !== firstPaymentTarget?.member?.id),
          ...(firstPaymentTarget ? [firstPaymentTarget.member] : []),
        ]}
        plans={plans.items}
        payments={[]}
        memberships={firstPaymentTarget ? [firstPaymentTarget.period] : []}
        submitting={submitting}
        onSubmit={handleFirstPayment}
        initial={
          firstPaymentTarget
            ? {
                memberId: firstPaymentTarget.member.id,
                membershipId: firstPaymentTarget.period.id,
                planId: firstPaymentTarget.period.planId,
                amount: String(firstPaymentTarget.amount),
              }
            : undefined
        }
        ptSurcharge={ptSurchargeRef.current}
      />

      <ConfirmDialog
        open={Boolean(archiving)}
        onCancel={() => setArchiving(null)}
        onConfirm={handleArchive}
        loading={submitting}
        title="Mark as left?"
        message={`${archiving?.name} will be hidden from active lists and reminders. Payments, attendance and history stay, and you can restore them anytime from the Left filter.`}
        confirmLabel="Mark as left"
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onCancel={() => setDeleting(null)}
        onConfirm={handlePermanentDelete}
        loading={submitting}
        danger
        title="Delete permanently?"
        message={`This removes ${deleting?.name} from the software for good. It cannot be undone. Use it only for a duplicate or a mistaken entry with no payments.`}
        confirmLabel="Delete permanently"
      />

      <ConfirmDialog
        open={Boolean(pendingInvite)}
        onCancel={() => setPendingInvite(null)}
        onConfirm={handleWhatsAppInvite}
        title={`Invite ${pendingInvite?.name || ''} to WhatsApp Group?`}
        message="This opens a WhatsApp chat with the member, pre-filled with an invite to your gym's WhatsApp group. Nothing is sent automatically — the member joins voluntarily."
        confirmLabel="Invite to WhatsApp Group"
      />
    </div>
  )
}
