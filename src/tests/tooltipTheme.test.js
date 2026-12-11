import { describe, expect, it } from 'vitest'
import { getTooltipThemeStyle } from '@/components/charts/tooltipTheme'

describe('getTooltipThemeStyle', () => {
  it('returns theme-aware styles for light and dark themes', () => {
    const light = getTooltipThemeStyle('light')
    const dark = getTooltipThemeStyle('dark')

    expect(light.contentStyle.background).toBe('#ffffff')
    expect(dark.contentStyle.background).toBe('#15181a')
    expect(light.contentStyle).not.toEqual(dark.contentStyle)
  })

  it('uses dark text on a light background in light theme', () => {
    const style = getTooltipThemeStyle('light')
    expect(style.contentStyle.color).toBe('#11150e')
    expect(style.itemStyle.color).toBe('#11150e')
    expect(style.labelStyle.color).toBe('#11150e')
  })

  it('uses light text on a dark background in dark theme', () => {
    const style = getTooltipThemeStyle('dark')
    expect(style.contentStyle.color).toBe('#f2f5ef')
    expect(style.itemStyle.color).toBe('#f2f5ef')
    expect(style.labelStyle.color).toBe('#f2f5ef')
  })

  it('always sets content, item and label styles (recharts item default would be unreadable otherwise)', () => {
    for (const theme of ['light', 'dark']) {
      const style = getTooltipThemeStyle(theme)
      expect(style.contentStyle).toBeDefined()
      expect(style.itemStyle).toBeDefined()
      expect(style.labelStyle).toBeDefined()
    }
  })
})
