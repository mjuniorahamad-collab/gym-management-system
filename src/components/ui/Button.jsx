import { forwardRef } from 'react'
import clsx from 'clsx'
import { motion, useReducedMotion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { springSnappy } from '@/motion/presets'

const VARIANTS = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  outline: 'btn-outline',
  danger: 'btn-danger',
  ghost: 'btn-ghost',
  success: 'btn-success',
}

const SIZES = {
  sm: 'btn-sm',
  md: '',
  lg: 'px-5 py-2.5 text-base',
  icon: 'btn-icon',
}

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, className, children, disabled, ...props },
  ref
) {
  const reduce = useReducedMotion()
  const pressable = !disabled && !loading && !reduce

  return (
    <motion.button
      ref={ref}
      className={clsx('btn', VARIANTS[variant], SIZES[size], className)}
      disabled={disabled || loading}
      whileTap={pressable ? { scale: 0.97 } : undefined}
      transition={springSnappy}
      {...props}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </motion.button>
  )
})
