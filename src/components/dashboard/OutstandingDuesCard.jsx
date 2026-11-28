import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ChevronDown, ChevronUp, Wallet } from 'lucide-react'
import { CountUp } from '@/motion/CountUp'
import { staggerContainer, useMotionVariants } from '@/motion/presets'
import { MemberPhoto } from '@/components/common/MemberPhoto'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { CSVExportButton } from '@/components/common/CSVExportButton'
import { exportDuesToCsv } from '@/services/export'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatCurrency } from '@/utils/formatters'

export function OutstandingDuesCard({ rows = [], totalDue = 0, count = 0, settings, canWrite, onRecord }) {
  const [expanded, setExpanded] = useState(true)
  const currency = settings?.currency
  const { fadeUp } = useMotionVariants()

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Outstanding Dues"
        subtitle="Members with unpaid membership amounts"
        actions={
          rows.length > 0 ? (
            <div className="flex items-center gap-2">
              {/*
                The ledger here is the canonical one (computeMemberFinanceRollups),
                so the accountant's "pending" sheet and the dashboard cannot
                disagree. CSV injection is handled by the shared downloadCsv.
              */}
              <CSVExportButton
                label="Export dues CSV"
                onExport={() => exportDuesToCsv(rows, settings)}
              />
              <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
                {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                {expanded ? 'Collapse' : 'Expand'}
              </Button>
            </div>
          ) : undefined
        }
      />

      <CardBody className="p-0">
        <motion.div
          initial="hidden"
          animate="show"
          variants={staggerContainer(0.09, 0.05)}
          className="flex flex-wrap items-center gap-x-10 gap-y-3 border-b border-amber-200/60 bg-gradient-to-r from-amber-50 via-amber-50/60 to-transparent px-5 py-5 dark:border-amber-500/15 dark:from-amber-500/10 dark:via-amber-500/5 dark:to-transparent"
        >
          <motion.div variants={fadeUp} className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/30 ring-1 ring-inset ring-white/25">
              <Wallet size={18} />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total outstanding due
              </p>
              <p className="font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                <CountUp
                  value={totalDue}
                  format={(v) => formatCurrency(v, currency)}
                  duration={1.1}
                  delay={0.2}
                />
              </p>
            </div>
          </motion.div>
          <motion.div variants={fadeUp}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Members with dues
            </p>
            <p className="font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
              <CountUp value={count} duration={0.9} delay={0.3} />
            </p>
          </motion.div>
        </motion.div>

        {rows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No outstanding dues"
            description="All memberships are fully paid. Members with a remaining due will appear here."
          />
        ) : !expanded ? null : (
          <div className="table-stack overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="th">Member</th>
                  <th className="th hidden lg:table-cell">Plan</th>
                  <th className="th">Total amount</th>
                  <th className="th hidden sm:table-cell">Paid</th>
                  <th className="th">Remaining due</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr
                    key={r.member.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="td" data-primary>
                      <Link to={`/members/${r.member.id}`} className="flex items-center gap-3">
                        <MemberPhoto member={r.member} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {r.member.name}
                          </p>
                          <p className="truncate text-xs text-slate-400">
                            {r.member.memberNo || '—'}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="td hidden lg:table-cell" data-label="Plan">
                      <Badge tone="indigo">{r.plan.name}</Badge>
                    </td>
                    <td className="td whitespace-nowrap" data-label="Total amount">
                      {formatCurrency(r.planAmount, currency)}
                    </td>
                    <td
                      className="td hidden whitespace-nowrap text-emerald-600 sm:table-cell"
                      data-label="Paid"
                    >
                      {formatCurrency(r.totalPaid, currency)}
                    </td>
                    <td className="td whitespace-nowrap font-semibold text-rose-600" data-label="Remaining due">
                      {formatCurrency(r.dueAmount, currency)}
                    </td>
                    <td className="td" data-actions>
                      <div className="flex justify-end">
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            title="Record payment"
                            onClick={() => onRecord(r.member, r.dueAmount, r.targetMembershipId)}
                          >
                            Record Payment
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
