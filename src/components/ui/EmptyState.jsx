import { Inbox } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'

export function EmptyState({ title = 'Nothing here yet', description, action, icon: Icon = Inbox }) {
  const reduce = useReducedMotion()

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
      <motion.div
        // A slow float so an empty screen still feels alive; a still tile when
        // the user has asked the OS to reduce motion.
        animate={reduce ? undefined : { y: [0, -6, 0] }}
        transition={reduce ? undefined : { duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/10 to-violet-500/10 text-indigo-500 ring-1 ring-inset ring-indigo-500/15 dark:from-indigo-400/15 dark:to-violet-400/10 dark:text-indigo-300"
      >
        <Icon size={26} />
      </motion.div>
      <div>
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</p>
        {description && (
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>
        )}
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
