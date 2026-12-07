import { describe, expect, it } from 'vitest'
import { formatHash, parseHash, type Route } from './route'

describe('route', () => {
  it('空や知らないハッシュは「今日」', () => {
    expect(parseHash('')).toEqual({ tab: 'today' })
    expect(parseHash('#')).toEqual({ tab: 'today' })
    expect(parseHash('#/unknown')).toEqual({ tab: 'today' })
    expect(parseHash('#sec-1')).toEqual({ tab: 'today' })
  })

  it('タブと教科書の章・見出しを読み取る', () => {
    expect(parseHash('#/drill')).toEqual({ tab: 'drill' })
    expect(parseHash('#/lesson')).toEqual({ tab: 'lesson' })
    expect(parseHash('#/lesson/cash')).toEqual({ tab: 'lesson', lessonId: 'cash' })
    expect(parseHash('#/lesson/cash/2')).toEqual({ tab: 'lesson', lessonId: 'cash', section: '2' })
    expect(parseHash('#/lesson/cash/summary/')).toEqual({ tab: 'lesson', lessonId: 'cash', section: 'summary' })
  })

  it('教科書以外のタブでは章を無視する', () => {
    expect(parseHash('#/plan/cash')).toEqual({ tab: 'plan' })
  })

  it('formatHash と parseHash は往復で一致する', () => {
    const routes: Route[] = [
      { tab: 'today' },
      { tab: 'settings' },
      { tab: 'lesson' },
      { tab: 'lesson', lessonId: 'fixedAssets' },
      { tab: 'lesson', lessonId: 'cash', section: 'checks' },
    ]
    for (const r of routes) expect(parseHash(formatHash(r))).toEqual(r)
    expect(formatHash({ tab: 'lesson', lessonId: 'cash', section: '0' })).toBe('#/lesson/cash/0')
  })
})
