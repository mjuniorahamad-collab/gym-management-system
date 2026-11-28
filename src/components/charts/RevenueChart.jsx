import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCurrency } from '@/utils/formatters'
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
              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="expense" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.24} />
              <stop offset="100%" stopColor="#f43f5e" stopOpacity={0} />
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
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
            dy={6}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
            width={54}
          />
          <Tooltip
            formatter={(value, name) => [formatCurrency(value), name]}
            cursor={{ stroke: '#6366f1', strokeWidth: 1, strokeDasharray: '3 4', strokeOpacity: 0.4 }}
            {...tooltipStyle}
          />
          <Area
            type="monotone"
            dataKey="income"
            name="Income"
            stroke="#6366f1"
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
            stroke="#f43f5e"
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
