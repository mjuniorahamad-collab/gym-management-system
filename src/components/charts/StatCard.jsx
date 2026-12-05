import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { CountUp } from '@/motion/CountUp'
import { EASE_OUT } from '@/motion/presets'

/**
 * Tone is a tinted square, not a saturated gradient: on the graphite surface a
 * filled gradient tile competes with the figure, and the figure is the point.
 */
const TONES = {
  indigo: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 ring-indigo-500/25',
  emerald: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25',
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-amber-500/25',
  sky: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 ring-sky-500/25',
  rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-rose-500/25',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-violet-500/25',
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
  goldAccent = false,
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
      className="card group relative overflow-hidden p-3.5 transition-colors duration-200 hover:border-indigo-500/25 sm:p-5"
    >
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="line-clamp-2 min-h-[2.4em] text-[10px] font-semibold uppercase leading-snug tracking-[0.16em] text-slate-500 dark:text-slate-400 sm:min-h-0 sm:line-clamp-1">
            {title}
            {goldAccent && (
              <span
                aria-hidden="true"
                className="ml-1.5 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-gold dark:bg-gold-light"
              />
            )}
          </p>
          {loading ? (
            <div className="mt-2 h-6 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800 sm:h-8 sm:w-24" />
          ) : (
            <p
              className={clsx(
                'mt-1.5 truncate font-display text-2xl font-extrabold tracking-[-0.03em] tabular-nums text-slate-900 dark:text-white sm:text-[32px]',
                goldAccent && 'border-b-2 border-gold/35 pb-0.5 dark:border-gold-light/30'
              )}
            >
              {countValue !== undefined ? (
                <CountUp value={countValue} format={formatValue} duration={1} delay={delay + 0.1} />
              ) : (
                value
              )}
            </p>
          )}
          {sub && (
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400 sm:line-clamp-1 sm:text-[11px]">
              {sub}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset sm:h-10 sm:w-10',
              TONES[tone] || TONES.indigo
            )}
          >
            <Icon size={16} className="sm:hidden" />
            <Icon size={18} className="hidden sm:block" />
          </div>
        )}
      </div>
    </motion.div>
  )
}
