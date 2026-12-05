import { useMemo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Flame, Lock, Sparkles, Trophy } from 'lucide-react'
import clsx from 'clsx'
import { addDaysToKey, gymDayKey, gymTodayKey } from '@/utils/gymTime'
import { EASE_OUT, springSnappy } from '@/motion/presets'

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

/** Tick marks around the ring: a quiet dial that gives the ring a scale. */
function RingTicks() {
  return (
    <g>
      {Array.from({ length: 40 }, (_, i) => {
        const angle = (i / 40) * Math.PI * 2
        const inner = i % 5 === 0 ? 51 : 53
        return (
          <line
            key={i}
            x1={60 + Math.cos(angle) * inner}
            y1={60 + Math.sin(angle) * inner}
            x2={60 + Math.cos(angle) * 55}
            y2={60 + Math.sin(angle) * 55}
            strokeWidth={i % 5 === 0 ? 1.4 : 0.9}
            strokeLinecap="round"
            className="stroke-slate-300/50 dark:stroke-white/10"
          />
        )
      })}
    </g>
  )
}

export function MomentumCard({ attendance, members, dues, stats, timezone }) {
  const reduce = useReducedMotion()
  const data = useMemo(
    () => computeMomentum({ attendance, members, dues, stats, timezone }),
    [attendance, members, dues, stats, timezone]
  )

  const radius = 46
  const circumference = 2 * Math.PI * radius
  const dash = circumference * (1 - data.progress)
  const percent = Math.round(data.progress * 100)

  return (
    <section
      aria-labelledby="momentum-title"
      className="card group relative overflow-hidden p-4 transition-shadow duration-300 hover:shadow-card-hover sm:p-5"
    >
      {/* Layered washes: one lime bloom up-right for depth, one low-left so the
          card never looks like a flat panel. */}
      <div className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[#c6e451]/[0.08] blur-3xl transition-opacity duration-500 group-hover:opacity-80 dark:bg-[#c6e451]/[0.12]" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-[#c6e451]/[0.04] blur-3xl dark:bg-[#c6e451]/[0.06]" />
      {/* Hairline highlight along the top edge — a single bright line reads as
          glass and separates the card from the page without a heavy border. */}
      <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent dark:via-white/15" />

      <header className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-slate-500 dark:text-slate-400">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#7e9a15] opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#67800f] dark:bg-[#c6e451]" />
            </span>
            Momentum
          </p>
          <h3
            id="momentum-title"
            className="mt-1.5 font-display text-base font-semibold tracking-tight text-slate-900 dark:text-white"
          >
            This week at the floor
          </h3>
        </div>

        <motion.span
          initial={reduce ? false : { opacity: 0, y: -6, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={reduce ? { duration: 0 } : { ...springSnappy, delay: 0.1 }}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#7e9a15]/20 bg-[#f2fad3] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#4c6309] dark:border-[#c6e451]/25 dark:bg-[#c6e451]/10 dark:text-[#c6e451]"
        >
          <Trophy size={11} strokeWidth={2.4} />
          {data.earned}/{data.badges.length} unlocked
        </motion.span>
      </header>

      <div className="relative mt-5 grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-7">
        {/* Weekly goal ring + the week's numbers */}
        <div className="flex items-center gap-4 sm:gap-5">
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={reduce ? undefined : { scale: 1.03 }}
            transition={reduce ? { duration: 0 } : { ...springSnappy, delay: 0.05 }}
            className="relative h-[118px] w-[118px] shrink-0"
          >
            <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
              <defs>
                <linearGradient id="momentum-arc" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#7e9a15" />
                  <stop offset="55%" stopColor="#b7e03a" />
                  <stop offset="100%" stopColor="#e8fba9" />
                </linearGradient>
              </defs>
              <RingTicks />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="8"
                className="stroke-slate-200/90 dark:stroke-white/[0.07]"
              />
              <motion.circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="8"
                strokeLinecap="round"
                stroke="url(#momentum-arc)"
                strokeDasharray={circumference}
                transform="rotate(-90 60 60)"
                initial={{ strokeDashoffset: reduce ? dash : circumference }}
                animate={{ strokeDashoffset: dash }}
                /* Long, decelerating sweep: the arc arrives fast and settles
                   slowly, so the eye follows the tip instead of jumping. */
                transition={
                  reduce ? { duration: 0 } : { duration: 1.4, ease: EASE_OUT, delay: 0.15 }
                }
                style={{ filter: 'drop-shadow(0 0 8px rgba(183,224,58,0.35))' }}
              />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <motion.span
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduce ? { duration: 0 } : { duration: 0.4, ease: EASE_OUT, delay: 0.5 }}
                className="font-display text-[26px] font-extrabold leading-none tabular-nums text-slate-900 dark:text-white"
              >
                {percent}%
              </motion.span>
              <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                of goal
              </span>
            </div>
          </motion.div>

          <div className="min-w-0">
            <p className="font-display text-[34px] font-extrabold leading-none tabular-nums text-slate-900 dark:text-white">
              {data.weekCount}
              <span className="ml-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                / {data.weekGoal}
              </span>
            </p>
            <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              check-ins this week
            </p>
            <motion.span
              initial={reduce ? false : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.4, ease: EASE_OUT, delay: 0.55 }}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#c6e451]/12 px-2 py-1 text-[11px] font-semibold text-[#4c6309] dark:bg-[#c6e451]/10 dark:text-[#c6e451]"
            >
              <motion.span
                animate={reduce ? undefined : { rotate: [0, -8, 6, 0], scale: [1, 1.08, 1] }}
                transition={
                  reduce ? undefined : { duration: 2.6, repeat: Infinity, repeatDelay: 2.4, ease: 'easeInOut' }
                }
                className="inline-flex"
              >
                <Flame size={12} strokeWidth={2.6} />
              </motion.span>
              {data.streak}-day streak
            </motion.span>
          </div>
        </div>

        {/* Seven-day pulse — each bar rises with a small overshoot (squash and
            stretch) and reports its count on hover/focus. */}
        <div className="flex items-end justify-between gap-1.5 sm:gap-2">
          {data.week.map((day, i) => {
            // Height, not colour alone: the bar reads even in greyscale, and
            // 7 bars fit a 320px phone without horizontal scroll.
            const level = day.count === 0 ? 0 : Math.min(1, 0.35 + day.count / 12)
            const height = Math.max(level * 100, day.count ? 16 : 8)
            return (
              <div
                key={day.key}
                className="group/bar relative flex min-w-0 flex-1 flex-col items-center gap-2"
              >
                <div
                  className={clsx(
                    'relative flex h-16 w-full items-end justify-center overflow-hidden rounded-lg transition-colors duration-300',
                    day.isToday
                      ? 'bg-[#c6e451]/12 ring-1 ring-inset ring-[#7e9a15]/30 dark:bg-[#c6e451]/10 dark:ring-[#c6e451]/25'
                      : 'bg-slate-100/70 group-hover/bar:bg-slate-200/60 dark:bg-white/[0.04] dark:group-hover/bar:bg-white/[0.07]'
                  )}
                >
                  <motion.div
                    initial={reduce ? false : { height: 0 }}
                    animate={{ height: `${height}%` }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : {
                            type: 'spring',
                            stiffness: 240,
                            damping: 17,
                            mass: 0.6,
                            delay: 0.25 + i * 0.045,
                          }
                    }
                    style={{ transformOrigin: 'bottom' }}
                    className={clsx(
                      'w-full rounded-md',
                      day.count
                        ? 'bg-gradient-to-t from-[#7e9a15] via-[#a9cf2c] to-[#c6e451]'
                        : 'bg-slate-300/90 dark:bg-white/20'
                    )}
                  />
                </div>
                {/* Count readout: only on pointer devices, so it never covers
                    the bars on touch. It is the same number the bar encodes. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 z-10 hidden -translate-y-full justify-center opacity-0 transition-all duration-200 group-hover/bar:-translate-y-[calc(100%+2px)] group-hover/bar:opacity-100 sm:flex"
                >
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white shadow-sm dark:bg-white dark:text-slate-900">
                    {day.count}
                  </span>
                </span>
                <span
                  className={clsx(
                    'text-[10px] uppercase transition-colors duration-200',
                    day.isToday
                      ? 'font-bold text-[#4c6309] dark:text-[#c6e451]'
                      : 'font-semibold text-slate-500 dark:text-slate-500'
                  )}
                >
                  {day.letter}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-4 dark:border-white/[0.06]">
        {data.badges.map((badge, i) => {
          const Icon = badge.earned ? badge.icon : Lock
          return (
            <motion.div
              key={badge.id}
              initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { ...springSnappy, delay: 0.4 + i * 0.08 }
              }
              whileHover={reduce ? undefined : { y: -3 }}
              whileTap={reduce ? undefined : { scale: 0.98 }}
              title={badge.hint}
              className={clsx(
                'group/badge relative flex min-w-0 items-center gap-2 overflow-hidden rounded-lg border px-2 py-2 transition-colors duration-300',
                badge.earned
                  ? 'border-[#7e9a15]/20 bg-gradient-to-br from-[#f2fad3]/90 to-[#e9f7bf]/60 text-[#435609] dark:border-[#c6e451]/20 dark:from-[#c6e451]/[0.12] dark:to-transparent dark:text-[#c6e451]'
                  : 'border-slate-200/70 bg-slate-50/60 text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-500'
              )}
            >
              {badge.earned && !reduce && (
                /* A slow shine that crosses an earned badge every few seconds:
                   secondary action, quiet enough to read as polish. */
                <motion.span
                  aria-hidden="true"
                  initial={{ x: '-140%' }}
                  animate={{ x: '220%' }}
                  transition={{
                    duration: 1.1,
                    ease: 'easeInOut',
                    repeat: Infinity,
                    repeatDelay: 4.5,
                    delay: 1.2 + i * 0.4,
                  }}
                  className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-white/40 dark:bg-white/10"
                />
              )}
              <span
                className={clsx(
                  'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-transform duration-300 group-hover/badge:scale-110 group-hover/badge:-rotate-3',
                  badge.earned
                    ? 'bg-[#c6e451]/30 text-[#435609] dark:bg-[#c6e451]/15 dark:text-[#c6e451]'
                    : 'bg-slate-100 text-slate-400 dark:bg-white/[0.05] dark:text-slate-500'
                )}
              >
                <Icon size={14} strokeWidth={2.4} />
              </span>
              <span className="relative min-w-0">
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
