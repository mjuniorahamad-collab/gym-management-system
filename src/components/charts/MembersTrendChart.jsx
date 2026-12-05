import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useTheme } from '@/hooks/useTheme'
import { getTooltipThemeStyle } from './tooltipTheme'
import { ChartFrame } from './ChartFrame'

export function MembersTrendChart({ data }) {
  const { theme } = useTheme()
  const tooltipStyle = getTooltipThemeStyle(theme)

  return (
    <ChartFrame
      title="New members per month, last 6 months"
      description="Count of members whose join date falls in each of the last six months."
      columns={['Month', 'New members']}
      rows={data.map((d) => ({ Month: d.label, 'New members': d.newMembers }))}
    >
      <ResponsiveContainer width="100%" height={280}>
        <AreaChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="joiners" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6ee7a8" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#6ee7a8" stopOpacity={0} />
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
            allowDecimals={false}
            width={30}
          />
          <Tooltip
            cursor={{ stroke: '#6ee7a8', strokeWidth: 1, strokeDasharray: '3 4', strokeOpacity: 0.4 }}
            {...tooltipStyle}
          />
          <Area
            type="monotone"
            dataKey="newMembers"
            name="New members"
            stroke="#6ee7a8"
            strokeWidth={2.5}
            fill="url(#joiners)"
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
