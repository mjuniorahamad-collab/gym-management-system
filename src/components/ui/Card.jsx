import clsx from 'clsx'

export function Card({ className, children, ...props }) {
  return (
    <div className={clsx('card', className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, actions, className }) {
  return (
    <div className={clsx('flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/5', className)}>
      {/* A long subtitle wraps inside the title block instead of pushing a
          small action icon onto its own line. The 12rem floor still lets a
          wide pair of buttons wrap below the title on a phone instead of
          squeezing it into two words. */}
      <div className="min-w-[12rem] flex-1">
        {title && (
          <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h3>
        )}
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className, children }) {
  return <div className={clsx('p-5', className)}>{children}</div>
}
