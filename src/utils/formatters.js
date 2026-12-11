import { CURRENCIES } from './constants'

const currencySymbols = Object.fromEntries(CURRENCIES.map((c) => [c.code, c.symbol]))

export function formatCurrency(amount, currency = 'INR') {
  const symbol = currencySymbols[currency] || currency
  const n = Number(amount) || 0
  // The minus belongs in front of the symbol ("-₹218,000"), not between the
  // symbol and the digits ("₹-218,000"). Reports shows negative net figures.
  const value = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(Math.abs(n))
  return `${n < 0 ? '-' : ''}${symbol}${value}`
}

/**
 * Short money for chart axes: ₹2.5L, ₹240K. A full ₹248,500 on a 54px tick
 * wraps or clips, and the axis only needs the order of magnitude.
 */
export function formatCompactCurrency(amount, currency = 'INR') {
  const symbol = currencySymbols[currency] || currency
  const n = Number(amount) || 0
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs < 1000) return `${sign}${symbol}${abs}`
  const units = [
    { value: 1e7, suffix: 'Cr' },
    { value: 1e5, suffix: 'L' },
    { value: 1e3, suffix: 'K' },
  ]
  const unit = units.find((u) => abs >= u.value) || units[2]
  const scaled = abs / unit.value
  const text = (scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1)).replace(/\.0$/, '')
  return `${sign}${symbol}${text}${unit.suffix}`
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Number(value) || 0)
}

export function formatDate(dateInput) {
  if (!dateInput) return '—'
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(dateInput) {
  if (!dateInput) return '—'
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatTime(dateInput) {
  if (!dateInput) return '—'
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export function timeAgo(dateInput) {
  if (!dateInput) return '—'
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000)
  const intervals = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, secs] of intervals) {
    const value = Math.floor(seconds / secs)
    if (value >= 1) return `${value} ${unit}${value > 1 ? 's' : ''} ago`
  }
  return 'just now'
}

export function initials(name) {
  if (!name) return '?'
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
}
