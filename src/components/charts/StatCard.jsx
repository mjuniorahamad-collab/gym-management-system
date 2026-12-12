import { useId } from 'react'
import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { CountUp } from '@/motion/CountUp'
import { EASE_OUT } from '@/motion/presets'

/**
 * One accent, not five. The icon tile is a lime tint on every card; the figure
 * carries the meaning, and a per-card rainbow made four numbers compete.
 * `tone` is accepted for call-site compatibility but no longer changes colour.
 */
const TILE = 'bg-indigo-500/12 text-indigo-700 ring-indigo-500/25 dark:text-indigo-300'

/**
 * A tiny inline trend for the headline numbers. Drawn as a plain SVG rather
 * than a chart library: it needs no axes, no tooltip and no layout work, and
 * four of these render on first paint.
 */
function Spark({ values, delay = 0 }) {
  const reduce = useReducedMotion()
  // Four cards each mount a <defs>; a fixed id would make every sparkline point
  // at whichever gradient the browser read first. `useId` keeps one per card
  // (colons stripped so `url(#…)` stays valid).
  const uid = useId().replace(/:/g, '')
  const fillId = `spark-fill-${uid}`

  const points = (values || []).filter((v) => Number.isFinite(v))
  if (points.length < 2) return null

  const w = 120
  const h = 30
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = w / (points.length - 1)
  const coords = points.map((v, i) => [i * step, h - 3 - ((v - min) / span) * (h - 8)])
  const line = coords
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ')
  const area = `${line} L${w} ${h} L0 ${h} Z`

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-2 h-[30px] w-full text-indigo-700 dark:text-indigo-400"
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          {/* A rising line leaves a tall wedge of fill. On cream paper a 20%
              wash of olive reads as a grey block, so light stays fainter than
              dark. */}
          <stop offset="0%" stopColor="currentColor" className="[stop-opacity:0.06] dark:[stop-opacity:0.22]" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${fillId})`} />
      <motion.path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        initial={reduce ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: EASE_OUT, delay: reduce ? 0 : delay }}
      />
    </svg>
  )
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
  sub,
  loading,
  delay = 0,
  goldAccent = false,
  spark,
  featured = false,
}) {
  const reduce = useReducedMotion()

  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT, delay: reduce ? 0 : delay }}
      className={clsx(
        'card group relative overflow-hidden p-3.5 transition-[transform,border-color,box-shadow] duration-200 sm:p-4',
        // Hover lift only on a real pointer: a touch screen would keep the last
        // tapped card lifted until the next tap.
        '[@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-indigo-500/40 [@media(hover:hover)]:hover:shadow-card-hover',
        // Light stays a white card with a lime edge: a tinted card plus a lime
        // figure plus a lime spark read as one green wash.
        featured && 'border-indigo-500/30 dark:bg-indigo-500/[0.04]'
      )}
    >
      {/* 1px champagne trim on the top-left corner: a metal edge, not a border. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-0 h-px w-12 bg-gradient-to-r from-champagne/70 to-transparent"
      />
      {featured && (
        // A soft lime bloom in the top corner. It is the only decoration on the
        // card, so the revenue figure keeps its weight.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-transparent blur-2xl dark:bg-indigo-500/[0.09]"
        />
      )}
      {/* Title, icon and figure stay in ONE container: the card is one unit, so
          anything that reads the card by its title also reaches its number. */}
      <div className="relative">
        <p className="line-clamp-2 min-h-[2.4em] pr-12 text-[10px] font-semibold uppercase leading-snug tracking-[0.16em] text-slate-500 dark:text-slate-400 sm:min-h-0 sm:line-clamp-1">
          {title}
          {goldAccent && (
            <span aria-hidden="true" className="ml-1.5 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-gold" />
          )}
        </p>
        {Icon && (
          <div
            className={clsx(
              'absolute right-0 top-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset sm:h-10 sm:w-10',
              TILE
            )}
          >
            <Icon size={16} className="sm:hidden" />
            <Icon size={18} className="hidden sm:block" />
          </div>
        )}
        {loading ? (
          <div className="mt-2 h-6 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800 sm:h-8 sm:w-24" />
        ) : (
          <p
            className={clsx(
              'mt-1.5 truncate font-display text-2xl font-extrabold tracking-[-0.03em] tabular-nums sm:text-[30px]',
              featured ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-900 dark:text-white'
            )}
          >
            {countValue !== undefined ? (
              <CountUp value={countValue} format={formatValue} duration={1} delay={delay + 0.1} />
            ) : (
              value
            )}
          </p>
        )}
      </div>
      {sub && (
        <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400 sm:line-clamp-1 sm:text-[11px]">
          {sub}
        </p>
      )}
      <Spark values={spark} delay={delay + 0.3} />
    </motion.div>
  )
}
