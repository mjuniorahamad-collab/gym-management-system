import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { MobileNav } from './MobileNav'
import { Outlet, useLocation } from 'react-router-dom'
import { backfillMemberNumbers } from '@/services/memberNumbers'
import { OfflineActionsNotice } from '@/components/ui/OfflineActionsNotice'

const LayoutContext = createContext({
  sidebarOpen: false,
  setSidebarOpen: () => {},
})
export const useLayout = () => useContext(LayoutContext)

let backfillStarted = false

export function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Desktop icon rail with hover-expand. The rail stays on screen at 76px so
  // every destination is one icon away; hovering it slides out the full width
  // as an overlay, and leaving slides it back to the icons. The page keeps its
  // 76px offset throughout, so nothing reflows while the rail opens.
  const [expanded, setExpanded] = useState(false)
  const openTimer = useRef(null)
  const closeTimer = useRef(null)

  useEffect(
    () => () => {
      clearTimeout(openTimer.current)
      clearTimeout(closeTimer.current)
    },
    []
  )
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

  const revealSidebar = () => {
    clearTimeout(closeTimer.current)
    clearTimeout(openTimer.current)
    if (expanded) return
    openTimer.current = setTimeout(() => setExpanded(true), 100)
  }

  const scheduleHide = () => {
    clearTimeout(openTimer.current)
    closeTimer.current = setTimeout(() => setExpanded(false), 240)
  }

  // Escape closes the expanded rail, the same as moving the pointer away.
  useEffect(() => {
    if (!expanded) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expanded])

  return (
    <LayoutContext.Provider
      value={{
        sidebarOpen,
        setSidebarOpen,
        expanded,
        revealSidebar,
        scheduleHide,
        collapseSidebar: () => setExpanded(false),
      }}
    >
      <div className="flex min-h-screen bg-[#f3f5ee] dark:bg-[#08090a]">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col lg:pl-[4.75rem]">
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
