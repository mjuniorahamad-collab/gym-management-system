import { useMemo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Flame, Lock, Sparkles, Trophy } from 'lucide-react'
import clsx from 'clsx'
import { addDaysToKey, gymDayKey, gymTodayKey } from '@/utils/gymTime'
import { EASE_OUT } from '@/motion/presets'

/**
 * Momentum — the gamified layer of the dashboard.
 *
 * Every figure here is derived from data the gym actually produced (check-ins,
 * active members, dues, this month's ledger), never from a stored score, so it
 * cannot drift: a quiet week genuinely drops the streak, and a clean ledger
 * genuinely unlocks "Clean sheet". Nothing is written back to Firestore.
 */

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** Consecutive days with at least one check-in, ending today (or yesterday, so
 *  a streak does not read as zero before the first member arrives). */
function computeStreak(dayKeys, todayKey) {
  // Pure calendar-key arithmetic: no Date, so no browser timezone can shift a
  // day boundary and break a streak that the front desk can see is real.
  let key = dayKeys.has(todayKey) ? todayKey : addDaysToKey(todayKey, -1)
  let streak = 0
  for (let i = 0; i < 400; i += 1) {
    if (!dayKeys.has(key)) break
    streak += 1
    key = addDaysToKey(key, -1)
  }
  return streak
}

/** Weekday index (0 = Sunday) of a `YYYY-MM-DD` key, without a local Date. */
function weekdayOfKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

function computeMomentum({ attendance = [], members = [], dues, stats, timezone }) {
  const dayKeys = new Set()
  const byDay = new Map()
  for (const record of attendance) {
    const stamp = record.checkIn || record.date
    if (!stamp) continue
    const key = gymDayKey(stamp, timezone)
    if (!key) continue
    dayKeys.add(key)
    byDay.set(key, (byDay.get(key) || 0) + 1)
  }

  const todayKey = gymTodayKey(timezone)
  const week = []
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDaysToKey(todayKey, -i)
    week.push({
      key,
      letter: DAY_LETTERS[weekdayOfKey(key)],
      count: byDay.get(key) || 0,
      isToday: i === 0,
    })
  }

  const weekCount = week.reduce((sum, d) => sum + d.count, 0)
  const activeMembers = stats?.activeMembers || 0
  // Three sessions a week per active member is the industry "healthy usage"
  // line; floor of 10 keeps a brand-new gym from showing 0/0.
  const weekGoal = Math.max(10, activeMembers * 3)
  const progress = weekGoal > 0 ? Math.min(1, weekCount / weekGoal) : 0

  const streak = computeStreak(dayKeys, todayKey)

  const badges = [
    {
      id: 'streak',
      label: 'On a roll',
      hint: '7-day check-in streak',
      icon: Flame,
      earned: streak >= 7,
    },
    {
      id: 'squad',
      label: 'Full house',
      hint: '25 active members',
      icon: Trophy,
      earned: activeMembers >= 25,
    },
    {
      id: 'sheet',
      label: 'Clean sheet',
      hint: 'No outstanding dues',
      icon: Sparkles,
      earned: Boolean(members.length) && (dues?.count || 0) === 0,
    },
  ]

  return {
    streak,
    week,
    weekCount,
    weekGoal,
    progress,
    badges,
    earned: badges.filter((b) => b.earned).length,
  }
}

export function MomentumCard({ attendance, members, dues, stats, timezone }) {
  const reduce = useReducedMotion()
  const data = useMemo(
    () => computeMomentum({ attendance, members, dues, stats, timezone }),
    [attendance, members, dues, stats, timezone]
  )

  const radius = 42
  const circumference = 2 * Math.PI * radius
  const dash = circumference * (1 - data.progress)

  return (
    <section className="card relative overflow-hidden p-4 sm:p-5">
      {/* A single soft lime wash keeps the card in the same family as the hero
          without competing with it. */}
      <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#c6e451]/[0.07] blur-2xl dark:bg-[#c6e451]/10" />

      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400">
            Momentum
          </p>
          <h3 className="mt-1 font-display text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
            This week at the floor
          </h3>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7e9a15]/25 bg-[#f2fad3] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#50660c] dark:border-[#c6e451]/25 dark:bg-[#c6e451]/10 dark:text-[#c6e451]">
          <Trophy size={11} />
          {data.earned}/{data.badges.length} unlocked
        </span>
      </div>

      <div className="relative mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
        {/* Weekly goal ring */}
        <div className="flex items-center gap-4">
          <div className="relative h-[104px] w-[104px] shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                strokeWidth="7"
                className="stroke-slate-200/80 dark:stroke-white/[0.08]"
              />
              <motion.circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                strokeWidth="7"
                strokeLinecap="round"
                stroke="#b7e03a"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: reduce ? dash : circumference }}
                animate={{ strokeDashoffset: dash }}
                transition={{ duration: reduce ? 0 : 1.1, ease: EASE_OUT, delay: 0.15 }}
                style={{ filter: 'drop-shadow(0 0 6px rgba(183,224,58,0.35))' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-2xl font-extrabold tabular-nums leading-none text-slate-900 dark:text-white">
                {Math.round(data.progress * 100)}%
              </span>
              <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Goal
              </span>
            </div>
          </div>

          <div className="min-w-0">
            <p className="font-display text-3xl font-extrabold leading-none tabular-nums text-slate-900 dark:text-white">
              {data.weekCount}
              <span className="ml-1 text-sm font-semibold text-slate-400">/ {data.weekGoal}</span>
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              check-ins this week
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#c6e451]/10 px-2 py-1 text-[11px] font-semibold text-[#67800f] dark:text-[#c6e451]">
              <Flame size={12} /> {data.streak}-day streak
            </p>
          </div>
        </div>

        {/* Seven-day pulse */}
        <div>
          <div className="flex items-end justify-between gap-1.5">
            {data.week.map((day) => {
              // Height, not colour alone: the bar reads even in greyscale, and
              // 7 bars fit a 320px phone without horizontal scroll.
              const level = day.count === 0 ? 0 : Math.min(1, 0.35 + day.count / 12)
              return (
                <div key={day.key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-14 w-full items-end justify-center rounded-md bg-slate-100/80 dark:bg-white/[0.04]">
                    <motion.div
                      initial={{ height: reduce ? undefined : 0 }}
                      animate={{ height: `${Math.max(level * 100, day.count ? 14 : 7)}%` }}
                      transition={{ duration: reduce ? 0 : 0.6, ease: EASE_OUT, delay: 0.25 }}
                      className={clsx(
                        'w-full rounded-md',
                        day.count
                          ? 'bg-gradient-to-t from-[#7e9a15] to-[#c6e451]'
                          : 'bg-slate-300 dark:bg-white/20'
                      )}
                    />
                  </div>
                  <span
                    className={clsx(
                      'text-[10px] font-semibold uppercase',
                      day.isToday
                        ? 'text-[#67800f] dark:text-[#c6e451]'
                        : 'text-slate-400 dark:text-slate-500'
                    )}
                  >
                    {day.letter}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-3 dark:border-white/[0.06]">
        {data.badges.map((badge, i) => {
          const Icon = badge.earned ? badge.icon : Lock
          return (
            <motion.div
              key={badge.id}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: EASE_OUT, delay: 0.35 + i * 0.06 }}
              whileHover={reduce ? undefined : { y: -2 }}
              title={badge.hint}
              className={clsx(
                'flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 transition-colors',
                badge.earned
                  ? 'border-[#7e9a15]/20 bg-[#f2fad3]/70 text-[#50660c] dark:border-[#c6e451]/20 dark:bg-[#c6e451]/[0.07] dark:text-[#c6e451]'
                  : 'border-slate-200/70 bg-slate-50/60 text-slate-400 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-500'
              )}
            >
              <span
                className={clsx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
                  badge.earned
                    ? 'bg-[#c6e451]/25 dark:bg-[#c6e451]/15'
                    : 'bg-slate-100 dark:bg-white/[0.05]'
                )}
              >
                <Icon size={14} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-bold">{badge.label}</span>
                <span className="block truncate text-[9px] font-medium uppercase tracking-[0.1em] opacity-70">
                  {badge.earned ? 'Earned' : badge.hint}
                </span>
              </span>
            </motion.div>
          )
        })}
      </div>
    </section>
  )
}
