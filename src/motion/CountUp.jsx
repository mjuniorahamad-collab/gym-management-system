import { useEffect, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { EASE_OUT } from './presets'

/**
 * Counts a number up from zero on mount, and between values when the data
 * changes. Kept as a leaf component so the per-frame state updates re-render
 * only this text node, never the card or table around it.
 *
 * `format` receives the in-flight number, so a currency keeps its symbol and
 * grouping while it ticks. Each frame is rounded, so a member count never
 * reads as "10.684" mid-flight.
 */
export function CountUp({ value = 0, format = (v) => v, duration = 0.9, delay = 0 }) {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(reduce ? value : 0)

  useEffect(() => {
    if (reduce) {
      setDisplay(value)
      return undefined
    }
    const controls = animate(display, value, {
      duration,
      delay,
      ease: EASE_OUT,
      onUpdate: (v) => setDisplay(Math.round(v)),
    })
    return () => controls.stop()
    // `display` is intentionally omitted: it is the previous frame's value and
    // re-running the effect on every tick would restart the count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, delay, reduce])

  return <>{format(display)}</>
}
