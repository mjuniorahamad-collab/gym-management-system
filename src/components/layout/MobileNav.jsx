import { NavLink } from 'react-router-dom'
import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { ClipboardCheck, LayoutDashboard, Menu, Users, Wallet } from 'lucide-react'
import { springSnappy } from '@/motion/presets'
import { useAuth } from '@/context/AuthContext'
import { useLayout } from './Layout'

/**
 * Bottom tab bar for phones.
 *
 * The sidebar is a drawer on mobile, which means every destination costs two
 * taps and a reach to the top-left corner. Front-desk work is four screens, so
 * those four get a thumb-sized target at the bottom; everything else stays
 * behind "More", which opens the same drawer. The bar floats above the page
 * edge (with the home-indicator inset kept clear) so content shows through
 * around its rounded corners.
 */
const ITEMS = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/members', label: 'Members', icon: Users, permission: 'members.view' },
  { to: '/attendance', label: 'Check-in', icon: ClipboardCheck, permission: 'members.view' },
  { to: '/payments', label: 'Payments', icon: Wallet, permission: 'finance.view' },
]

export function MobileNav() {
  const { can } = useAuth()
  const { setSidebarOpen } = useLayout()
  const reduce = useReducedMotion()
  const items = ITEMS.filter((item) => !item.permission || can(item.permission))

  return (
    <nav aria-label="Primary" className="fixed inset-x-2 bottom-0 z-30 pb-safe lg:hidden">
      <div className="mx-auto flex max-w-lg items-stretch gap-1 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/90">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  'flex min-h-[3rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold tracking-tight transition-colors',
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    // Shared element: the gradient tile travels between tabs.
                    <motion.span
                      layoutId="mobile-nav-active"
                      transition={reduce ? { duration: 0 } : springSnappy}
                      className="flex h-8 w-11 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-glow"
                    >
                      <Icon size={18} />
                    </motion.span>
                  ) : (
                    <span className="flex h-8 w-11 items-center justify-center rounded-lg transition-colors">
                      <Icon size={18} />
                    </span>
                  )}
                  {item.label}
                </>
              )}
            </NavLink>
          )
        })}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="flex min-h-[3rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold tracking-tight text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <span className="flex h-8 w-11 items-center justify-center">
            <Menu size={18} />
          </span>
          More
        </button>
      </div>
    </nav>
  )
}
