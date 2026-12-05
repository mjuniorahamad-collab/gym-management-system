import { Menu } from 'lucide-react'
import { motion } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { EASE_OUT } from '@/motion/presets'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { NAV_ITEMS } from '@/utils/constants'
import { roleLabel } from '@/utils/permissions'
import { initials } from '@/utils/formatters'
import { ThemeToggle } from './ThemeToggle'
import { OnlineIndicator } from './OnlineIndicator'
import { useLayout } from './Layout'

function sectionLabel(pathname) {
  const match = NAV_ITEMS.filter((item) => item.to !== '/').find((item) =>
    pathname.startsWith(item.to)
  )
  if (match) return match.label
  if (pathname.startsWith('/members/')) return 'Member profile'
  return 'Dashboard'
}

export function Topbar() {
  const { setSidebarOpen } = useLayout()
  const { profile } = useAuth()
  const { settings } = useSettings()
  const { pathname } = useLocation()

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_OUT }}
      className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200/70 bg-[#faf9f6]/85 px-3 backdrop-blur-xl dark:border-white/[0.06] dark:bg-[#0b0c0f]/85 sm:h-16 sm:gap-3 sm:px-4 lg:px-8"
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          onClick={() => setSidebarOpen(true)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white lg:hidden"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        {/* On a phone the drawer hides the gym name, so the header carries it. */}
        <p className="min-w-0 truncate font-display text-[12px] font-extrabold uppercase tracking-[0.16em] text-slate-900 dark:text-white lg:hidden">
          {settings.gymName || 'Gym Management System'}
        </p>

        {/* Desktop: the sidebar marks the destination, the header names it. */}
        <div className="hidden min-w-0 items-center gap-3 lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.8)]" />
          <p className="truncate text-[11px] font-bold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400">
            {sectionLabel(pathname)}
          </p>
          <span className="h-4 w-px bg-slate-200 dark:bg-white/10" />
          <OnlineIndicator />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <ThemeToggle />
        <div className="avatar bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 sm:hidden">
          {initials(profile?.name || '?')}
        </div>
        <div className="hidden items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white/70 py-1 pl-1 pr-3 dark:border-white/[0.08] dark:bg-white/[0.03] sm:flex">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-500/15 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
            {initials(profile?.name || '?')}
          </div>
          <div className="leading-tight">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {profile?.name || 'User'}
            </p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              {roleLabel(profile?.role)}
            </p>
          </div>
        </div>
      </div>
    </motion.header>
  )
}
