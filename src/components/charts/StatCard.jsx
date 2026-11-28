import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { CountUp } from '@/motion/CountUp'
import { EASE_OUT } from '@/motion/presets'

const TONES = {
  indigo: 'bg-gradient-to-br from-indigo-500 to-violet-500 shadow-indigo-500/30',
  emerald: 'bg-gradient-to-br from-emerald-500 to-teal-500 shadow-emerald-500/30',
  amber: 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/30',
  sky: 'bg-gradient-to-br from-sky-500 to-blue-500 shadow-sky-500/30',
  rose: 'bg-gradient-to-br from-rose-500 to-pink-500 shadow-rose-500/30',
  violet: 'bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-violet-500/30',
}

/**
 * `delay` lets a grid of cards ripple in one after another. `countValue` +
 * `formatValue` animate a number up from zero; `value` stays the static
 * fallback for anything that is not a plain number.
 */
export function StatCard({
  title,
  value,
  countValue,
  formatValue,
  icon: Icon,
  tone = 'indigo',
  sub,
  loading,
  delay = 0,
}) {
  const reduce = useReducedMotion()

  return (
    // Two of these fit side by side on a phone, so the four headline numbers are
    // visible without scrolling instead of four full-width cards.
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT, delay: reduce ? 0 : delay }}
      whileHover={reduce ? undefined : { y: -3 }}
      className="card group relative overflow-hidden p-3.5 transition-shadow duration-200 hover:shadow-card-hover sm:p-5"
    >
      <div className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-indigo-500/10 blur-2xl opacity-70 transition-opacity duration-200 group-hover:opacity-100 dark:bg-indigo-400/10" />
      <div className="relative flex items-start justify-between gap-2 sm:items-center">
        <div className="min-w-0">
          <p className="line-clamp-2 min-h-[2.4em] text-[11px] font-semibold uppercase leading-snug tracking-wide text-slate-500 dark:text-slate-400 sm:min-h-0 sm:line-clamp-1 sm:text-[11px]">
            {title}
          </p>
          {loading ? (
            <div className="mt-2 h-6 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800 sm:h-7 sm:w-24" />
          ) : (
            <p className="mt-1.5 truncate font-display text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white sm:text-[26px]">
              {countValue !== undefined ? (
                <CountUp value={countValue} format={formatValue} duration={1} delay={delay + 0.1} />
              ) : (
                value
              )}
            </p>
          )}
          {sub && (
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400 sm:line-clamp-1 sm:text-xs">
              {sub}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-lg ring-1 ring-inset ring-white/20 sm:h-11 sm:w-11',
              TONES[tone]
            )}
          >
            <Icon size={16} className="sm:hidden" />
            <Icon size={20} className="hidden sm:block" />
          </div>
        )}
      </div>
    </motion.div>
  )
}
