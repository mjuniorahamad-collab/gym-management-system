import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCompactCurrency, formatCurrency } from '@/utils/formatters'
import { useTheme } from '@/hooks/useTheme'
import { getTooltipThemeStyle } from './tooltipTheme'
import { ChartFrame } from './ChartFrame'

export function RevenueChart({ data }) {
  const { theme } = useTheme()
  const tooltipStyle = getTooltipThemeStyle(theme)

  return (
    <ChartFrame
      title="Cash flow, last 6 months"
      description="Monthly income and expense for the last six months."
      columns={['Month', 'Income', 'Expense']}
      rows={data.map((d) => ({ Month: d.label, Income: d.income, Expense: d.expense }))}
    >
      <ResponsiveContainer width="100%" height={280}>
        <AreaChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="income" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c6f24e" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#c6f24e" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="expense" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff6b5e" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#ff6b5e" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            strokeDasharray="2 6"
            stroke="currentColor"
            className="text-slate-200/80 dark:text-slate-800/80"
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--chart-tick)' }}
            axisLine={false}
            tickLine={false}
            dy={6}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--chart-tick)' }}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={(value) => formatCompactCurrency(value)}
          />
          <Tooltip
            formatter={(value, name) => [formatCurrency(value), name]}
            cursor={{ stroke: '#c6f24e', strokeWidth: 1, strokeDasharray: '3 4', strokeOpacity: 0.5 }}
            {...tooltipStyle}
          />
          <Area
            type="monotone"
            dataKey="income"
            name="Income"
            stroke="#c6f24e"
            strokeWidth={2.5}
            fill="url(#income)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
            isAnimationActive
            animationDuration={650}
            animationEasing="ease-out"
          />
          <Area
            type="monotone"
            dataKey="expense"
            name="Expense"
            stroke="#ff6b5e"
            strokeWidth={2}
            fill="url(#expense)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
            isAnimationActive
            animationDuration={650}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
