import { useId } from 'react'
import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { springSnappy } from '@/motion/presets'

export function Tabs({ tabs, active, onChange, label = 'Sections' }) {
  const reduce = useReducedMotion()
  // Each Tabs instance gets its own layoutId so two tab strips on one page do
  // not try to animate between each other.
  const pillId = useId()

  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex flex-wrap gap-1 rounded-lg border border-slate-200/70 bg-slate-100/80 p-1 dark:border-white/[0.06] dark:bg-white/[0.03]"
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange?.(tab.key)}
          className={clsx(
            'relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            active === tab.key
              ? 'text-[#0b0d06]'
              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          {active === tab.key && (
            <motion.span
              layoutId={`tab-pill-${pillId}`}
              className="absolute inset-0 rounded-md bg-indigo-500 shadow-[0_8px_18px_-12px_rgba(198,242,78,0.85)]"
              transition={reduce ? { duration: 0 } : springSnappy}
            />
          )}
          <span className="relative z-10">{tab.label}</span>
        </button>
      ))}
    </div>
  )
}
