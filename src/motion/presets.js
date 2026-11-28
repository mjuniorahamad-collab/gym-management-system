import { useReducedMotion } from 'framer-motion'

/**
 * The app's motion language.
 *
 * One set of springs and easings so every screen moves at the same speed: a
 * firm, quick spring for things that follow the pointer, a softer one for
 * surfaces that enter the page, and a single shared ease-out curve for
 * opacity/position fades. Everything here animates only `transform` and
 * `opacity`, so it stays on the compositor and never re-lays out a table.
 */

export const springSnappy = { type: 'spring', stiffness: 420, damping: 30, mass: 0.7 }

/** Shared ease-out curve ("expo-ish"): fast start, long settle. */
export const EASE_OUT = [0.22, 1, 0.36, 1]

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.34, ease: EASE_OUT } },
}

/** Parent variant: children stagger in instead of all landing at once. */
export const staggerContainer = (staggerChildren = 0.05, delayChildren = 0) => ({
  hidden: {},
  show: { transition: { staggerChildren, delayChildren } },
})

/** Reduced-motion fallback: opacity only, no transform, shorter. */
const reducedVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2, ease: 'easeOut' } },
}

/**
 * Variants for the current user's motion preference. When the OS asks for
 * reduced motion every transform is dropped (not just shortened), which is
 * what the setting means for vestibular disorders.
 */
export function useMotionVariants() {
  const reduce = useReducedMotion()
  return { fadeUp: reduce ? reducedVariants : fadeUp }
}
