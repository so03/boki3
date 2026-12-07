import { describe, expect, it } from 'vitest'
import { drillFor } from './drillFor'
import { generatePlan } from './generatePlan'

describe('drillFor', () => {
  const tasks = generatePlan({ startDate: '2026-12-07', examDate: '2027-01-06', minutesPerDay: 120 }).flatMap(
    (d) => d.tasks,
  )
  it('学習タスクは論点別演習、復習は間違えた問題、第1問対策はランダム15問', () => {
    expect(drillFor(tasks.find((t) => t.topicId === 'cash')!)).toEqual({ mode: 'topic', topicId: 'cash' })
    expect(drillFor(tasks.find((t) => t.title === '間違えた問題の復習')!)).toEqual({ mode: 'wrong' })
    expect(drillFor(tasks.find((t) => t.title.startsWith('第1問'))!)).toEqual({ mode: 'random', count: 15 })
  })
  it('第2問・第3問対策と試算表は表形式の問題へ', () => {
    expect(drillFor(tasks.find((t) => t.title.startsWith('第2問'))!)).toEqual({ mode: 'worksheet', part: '第2問' })
    expect(drillFor(tasks.find((t) => t.title.startsWith('第3問'))!)).toEqual({ mode: 'worksheet', part: '第3問', id: 'q3-fs-1' })
    expect(drillFor(tasks.find((t) => t.kind === 'learn' && t.topicId === 'trial-balance')!)).toEqual({
      mode: 'worksheet',
      part: '第3問',
    })
  })
  it('模試タスクは模擬試験へ', () => {
    expect(drillFor(tasks.find((t) => t.kind === 'mock')!)).toEqual({ mode: 'mock' })
  })
})
