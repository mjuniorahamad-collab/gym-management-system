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

function NavLinkItem({ item, onNavigate, reduce, expanded }) {
  const Icon = ICON_MAP[item.icon]
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      aria-label={item.label}
      title={!expanded ? item.label : undefined}
      className={({ isActive }) =>
        clsx(
          'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-semibold tracking-tight',
          !expanded && 'lg:justify-center lg:gap-0 lg:px-0',
          isActive ? 'text-[#0b0d06]' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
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
              className="absolute inset-0 rounded-lg bg-indigo-500 shadow-[0_10px_24px_-14px_rgba(198,242,78,0.9)]"
              transition={reduce ? { duration: 0 } : springSnappy}
            />
          )}
          {Icon && (
            <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center">
              <Icon size={17} strokeWidth={isActive ? 2.4 : 1.9} />
            </span>
          )}
          <span className={clsx('relative z-10 truncate', !expanded && 'lg:hidden')}>
            {item.label}
          </span>
        </>
      )}
    </NavLink>
  )
}

/**
 * The sidebar is the app's chassis: near-black graphite that stays dark in both
 * themes, with the indigo pill as the only saturated colour on screen. The pill
 * is the product's signature, so it is used once here and once per page.
 *
 * On a desktop the resting state is a 76px icon strip, so every destination is
 * visible without opening anything. Hovering the strip expands the full rail
 * over the page; moving away returns it to the icons.
 */
export function Sidebar() {
  const {
    sidebarOpen,
    setSidebarOpen,
    expanded,
    revealSidebar,
    scheduleHide,
    collapseSidebar,
  } = useLayout()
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

  // A chosen destination closes whatever is open: the phone drawer, and the
  // desktop rail when it expanded over the page.
  const handleNavigate = () => {
    setSidebarOpen(false)
    if (window.matchMedia('(min-width: 1024px)').matches) collapseSidebar()
  }

  // Only the desktop rail collapses back to icons; the phone drawer stays open
  // until the user closes it, so a stray pointer must not swipe it away.
  const hideIfDesktop = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) scheduleHide()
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
        onMouseEnter={revealSidebar}
        onMouseLeave={hideIfDesktop}
        onFocusCapture={revealSidebar}
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden border-r border-white/[0.06] bg-[#08090a] transition-[transform,width] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
          !expanded && 'lg:w-[4.75rem]',
          expanded && 'lg:shadow-[0_30px_80px_-24px_rgba(0,0,0,0.85)]',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          'lg:translate-x-0'
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(70%_100%_at_15%_0%,rgba(198,242,78,0.10),transparent_72%)]" />
        <div
          className={clsx(
            'relative flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-4',
            !expanded && 'lg:justify-center lg:px-2'
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-indigo-600 text-[#0b0d06] shadow-glow ring-1 ring-inset ring-white/30">
              <Dumbbell size={18} strokeWidth={2.6} />
            </div>
            <div className={clsx('min-w-0 leading-tight', !expanded && 'lg:hidden')}>
              <p className="truncate font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-white">
                {gymName}
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-champagne/60">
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
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-champagne/25 to-transparent"
          />
        </div>

        <nav
          aria-label="Main"
          className={clsx(
            'relative flex-1 space-y-5 overflow-y-auto px-3 py-5',
            !expanded && 'lg:space-y-3 lg:px-2'
          )}
        >
          {groups.map((group) => (
            <div key={group.label}>
              <p
                                  className={clsx(
                    'px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-600',
                    !expanded && 'lg:hidden'
                  )}
              >
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLinkItem
                    key={item.to}
                    item={item}
                    reduce={reduce}
                    expanded={expanded}
                    onNavigate={handleNavigate}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative border-t border-white/[0.06] p-3">
          <div
            className={clsx(
              'mb-2 flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-2',
              !expanded && 'lg:justify-center lg:px-0'
            )}
            title={!expanded ? `${profile?.name || 'User'} · ${roleLabel(profile?.role)}` : undefined}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-[11px] font-bold text-indigo-300 ring-1 ring-champagne/25">
              {initials(profile?.name || '?')}
            </div>
            <div className={clsx('min-w-0 leading-tight', !expanded && 'lg:hidden')}>
              <p className="truncate text-xs font-semibold text-slate-100">{profile?.name || 'User'}</p>
              <p className="truncate text-[10px] uppercase tracking-[0.16em] text-slate-500">
                {roleLabel(profile?.role)}
              </p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className={clsx(
              'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300',
              !expanded && 'lg:justify-center lg:px-0'
            )}
            title={!expanded ? 'Sign out' : undefined}
          >
            <LogOut size={16} />
            <span className={clsx(!expanded && 'lg:hidden')}>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  )
}
