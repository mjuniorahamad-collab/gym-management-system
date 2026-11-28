import { NavLink, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  BadgePercent,
  CalendarDays,
  ClipboardCheck,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Receipt,
  Settings as SettingsIcon,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { springSnappy } from '@/motion/presets'
import { NAV_ITEMS } from '@/utils/constants'
import { useAuth } from '@/context/AuthContext'
import { useSettings } from '@/context/SettingsContext'
import { roleLabel } from '@/utils/permissions'
import { initials } from '@/utils/formatters'
import { useLayout } from './Layout'

const ICON_MAP = {
  LayoutDashboard,
  Users,
  UserPlus,
  Dumbbell,
  CalendarDays,
  ClipboardCheck,
  Wallet,
  Receipt,
  BadgePercent,
  BarChart3,
  Settings: SettingsIcon,
}

function NavLinkItem({ item, onNavigate, reduce }) {
  const Icon = ICON_MAP[item.icon]
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
          isActive ? 'text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'
        )
      }
    >
      {({ isActive }) => (
        <>
          {/* The active destination is one shared element: it slides between
              items instead of blinking out and in. */}
          {isActive && (
            <motion.span
              layoutId="sidebar-active-pill"
              className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 shadow-glow"
              transition={reduce ? { duration: 0 } : springSnappy}
            />
          )}
          {Icon && (
            <span
              className={clsx(
                'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                isActive
                  ? 'bg-white/15 ring-1 ring-inset ring-white/20'
                  : 'text-slate-500 group-hover:bg-white/5 group-hover:text-slate-200'
              )}
            >
              <Icon size={17} />
            </span>
          )}
          <span className="relative z-10 truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  )
}

/**
 * The sidebar is the app's "ink" surface: a deep slate panel that stays dark in
 * both themes, so the light content area reads as the page and the navigation
 * reads as chrome. The gradient pill marks the active destination without
 * shifting the layout.
 */
export function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useLayout()
  const { can, signOut, profile } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const items = NAV_ITEMS.filter((item) => !item.permission || can(item.permission))

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <>
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      <aside
        className={clsx(
          // A long, decelerating slide: the drawer settles instead of snapping.
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden border-r border-white/5 bg-[#070b16] shadow-2xl shadow-slate-950/40 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          'lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(60%_100%_at_30%_0%,rgba(99,102,241,0.22),transparent_70%)]" />
        <div className="relative flex items-center justify-between gap-2 border-b border-white/5 px-4 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-500 to-violet-500 text-white shadow-glow ring-1 ring-inset ring-white/20">
              <Dumbbell size={19} />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold tracking-tight text-white">
                Gym Management
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                {settings.gymName || 'System'}
              </p>
            </div>
          </div>
          <button
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">
            Workspace
          </p>
          {items.map((item) => (
            <NavLinkItem
              key={item.to}
              item={item}
              reduce={reduce}
              onNavigate={() => setSidebarOpen(false)}
            />
          ))}
        </nav>

        <div className="relative border-t border-white/5 p-3">
          <div className="mb-2 flex items-center gap-2.5 rounded-xl px-2 py-2">
            <div className="avatar bg-gradient-to-br from-indigo-500 to-violet-500 text-white ring-0">
              {initials(profile?.name || '?')}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-semibold text-slate-100">{profile?.name || 'User'}</p>
              <p className="truncate text-[11px] text-slate-500">{roleLabel(profile?.role)}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>
    </>
  )
}
