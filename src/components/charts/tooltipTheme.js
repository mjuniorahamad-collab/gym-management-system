/**
 * Theme-aware tooltip styling for recharts charts.
 *
 * recharts renders each tooltip row with its own default `color: #333`, so the
 * wrapper color alone is not enough — contentStyle, itemStyle and labelStyle
 * must all carry the theme colors to stay readable in light and dark themes.
 */
export function getTooltipThemeStyle(theme) {
  const dark = theme === 'dark'
  return {
    contentStyle: {
      background: dark ? '#15181a' : '#ffffff',
      border: dark ? '1px solid #2a3032' : '1px solid #e0e4d6',
      borderRadius: 10,
      color: dark ? '#f2f5ef' : '#11150e',
      boxShadow: dark ? '0 12px 28px -16px rgba(0, 0, 0, 0.8)' : '0 12px 28px -18px rgba(12, 16, 8, 0.35)',
      fontSize: 13,
    },
    itemStyle: { color: dark ? '#f2f5ef' : '#11150e' },
    labelStyle: { color: dark ? '#f2f5ef' : '#11150e' },
  }
}
