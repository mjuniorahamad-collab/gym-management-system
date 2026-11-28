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
      className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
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
              ? 'text-slate-900 dark:text-slate-100'
              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          {active === tab.key && (
            <motion.span
              layoutId={`tab-pill-${pillId}`}
              className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-slate-900"
              transition={reduce ? { duration: 0 } : springSnappy}
            />
          )}
          <span className="relative z-10">{tab.label}</span>
        </button>
      ))}
    </div>
  )
}
