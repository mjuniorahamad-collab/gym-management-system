import { createContext, useContext, useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { MobileNav } from './MobileNav'
import { Outlet, useLocation } from 'react-router-dom'
import { backfillMemberNumbers } from '@/services/memberNumbers'
import { OfflineActionsNotice } from '@/components/ui/OfflineActionsNotice'

const LayoutContext = createContext({ sidebarOpen: false, setSidebarOpen: () => {} })
export const useLayout = () => useContext(LayoutContext)

let backfillStarted = false

export function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { pathname } = useLocation()
  const reduce = useReducedMotion()

  useEffect(() => {
    if (backfillStarted) return
    backfillStarted = true
    if (localStorage.getItem('memberNoBackfilled')) return
    backfillMemberNumbers()
      .then(() => localStorage.setItem('memberNoBackfilled', '1'))
      .catch(() => {})
  }, [])

  return (
    <LayoutContext.Provider value={{ sidebarOpen, setSidebarOpen }}>
      <div className="flex min-h-screen bg-[#f4f3ee] dark:bg-[#070908]">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
          <Topbar />
          {/* Renders nothing while online. When offline it says why the money
              actions on whatever page is open are disabled. */}
          <OfflineActionsNotice className="mx-3 mt-3 sm:mx-4 lg:mx-6" />
          {/* Phone-sized padding, plus room for the bottom tab bar so the last
              row of a table is never hidden behind it. */}
          {/* `key` remounts the wrapper per route so the page rises in; the
              transform is dropped (opacity only) under reduced motion. */}
          <motion.main
            key={pathname}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.15 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 px-3 py-4 pb-28 sm:px-4 lg:p-8 lg:pb-8"
          >
            <Outlet />
          </motion.main>
        </div>
        <MobileNav />
      </div>
    </LayoutContext.Provider>
  )
}
