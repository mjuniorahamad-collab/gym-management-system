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

/**
 * Navigation is grouped by what the gym is doing, not alphabetically: the floor
 * (who is here), the programmes (what is running), and the business (what it
 * earns). A single long list of eleven destinations made the sidebar a lookup
 * table; four short groups make it a map.
 */
const GROUPS = [
  { label: 'Floor', paths: ['/', '/members', '/leads', '/attendance'] },
  { label: 'Programmes', paths: ['/trainers', '/classes'] },
  { label: 'Business', paths: ['/payments', '/expenses', '/plans', '/reports'] },
  { label: 'System', paths: ['/settings'] },
]

function groupItems(items) {
  const byPath = new Map(items.map((item) => [item.to, item]))
  const groups = GROUPS.map((group) => ({
    label: group.label,
    items: group.paths.map((path) => byPath.get(path)).filter(Boolean),
  })).filter((group) => group.items.length > 0)

  // Anything the constant list gains later still shows up, in the last group.
  const placed = new Set(groups.flatMap((group) => group.items.map((item) => item.to)))
  const leftovers = items.filter((item) => !placed.has(item.to))
  if (leftovers.length > 0) {
    if (groups.length > 0) groups[groups.length - 1].items.push(...leftovers)
    else groups.push({ label: 'More', items: leftovers })
  }
  return groups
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
          'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-semibold tracking-tight',
          isActive ? 'text-[#0a0c0a]' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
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
              className="absolute inset-0 rounded-lg bg-[#c6e451] shadow-[0_10px_24px_-12px_rgba(198,228,81,0.75)]"
              transition={reduce ? { duration: 0 } : springSnappy}
            />
          )}
          {Icon && (
            <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center">
              <Icon size={17} strokeWidth={isActive ? 2.4 : 1.9} />
            </span>
          )}
          <span className="relative z-10 truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  )
}

/**
 * The sidebar is the app's chassis: near-black carbon that stays dark in both
 * themes, with the acid-lime pill as the only saturated colour on screen. The
 * pill is the product's signature, so it is used once here and once per page.
 */
export function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useLayout()
  const { can, signOut, profile } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const items = NAV_ITEMS.filter((item) => !item.permission || can(item.permission))
  const groups = groupItems(items)
  const gymName = settings.gymName || 'Gym Management System'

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
            className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-sm lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden border-r border-white/[0.06] bg-[#080a09] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          'lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(70%_100%_at_15%_0%,rgba(198,228,81,0.16),transparent_72%)]" />
        <div className="relative flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#c6e451] text-[#0a0c0a]">
              <Dumbbell size={18} strokeWidth={2.6} />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-[13px] font-extrabold uppercase tracking-[0.14em] text-white">
                {gymName}
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                Gym OS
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

        <nav className="relative flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-600">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLinkItem
                    key={item.to}
                    item={item}
                    reduce={reduce}
                    onNavigate={() => setSidebarOpen(false)}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative border-t border-white/[0.06] p-3">
          <div className="mb-2 flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#c6e451]/15 text-[11px] font-bold text-[#c6e451]">
              {initials(profile?.name || '?')}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-semibold text-slate-100">{profile?.name || 'User'}</p>
              <p className="truncate text-[10px] uppercase tracking-[0.16em] text-slate-500">
                {roleLabel(profile?.role)}
              </p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>
    </>
  )
}
