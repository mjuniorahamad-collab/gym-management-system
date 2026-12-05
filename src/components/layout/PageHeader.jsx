export function PageHeader({ title, subtitle, actions, className }) {
  return (
    <div className={`mb-6 flex flex-wrap items-end justify-between gap-3 ${className || ''}`}>
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-extrabold uppercase tracking-[-0.01em] text-slate-900 dark:text-white sm:text-3xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 sm:text-[13px]">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none">
          {actions}
        </div>
      )}
    </div>
  )
}
