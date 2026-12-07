import { describe, expect, it } from 'vitest'
import { topics } from '../../data/topics'
import { generatePlan, summarizeProgress } from './generatePlan'

const settings = { startDate: '2026-12-07', examDate: '2027-01-06', minutesPerDay: 120 }

describe('generatePlan', () => {
  const plan = generatePlan(settings)

  it('開始日から受験日前日までの30日分を作る', () => {
    expect(plan).toHaveLength(30)
    expect(plan[0].date).toBe('2026-12-07')
    expect(plan.at(-1)!.date).toBe('2027-01-05')
    expect(plan.map((d) => d.dayNumber)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1))
  })

  it('インプット → 演習 → 直前の順に並ぶ', () => {
    const phases = plan.map((d) => d.phase)
    expect(phases[0]).toBe('input')
    expect(phases.at(-1)).toBe('final')
    expect(phases.indexOf('practice')).toBeGreaterThan(phases.lastIndexOf('input'))
  })

  it('全論点をインプット期に一度は学習する', () => {
    const learned = new Set(
      plan.flatMap((d) => d.tasks).filter((t) => t.kind === 'learn').map((t) => t.topicId),
    )
    expect([...learned].sort()).toEqual(topics.map((t) => t.id).sort())
  })

  it('模擬試験を複数回含み、最後の演習日は模試', () => {
    const mocks = plan.filter((d) => d.tasks.some((t) => t.kind === 'mock'))
    expect(mocks.length).toBeGreaterThanOrEqual(3)
    const lastPractice = plan.filter((d) => d.phase === 'practice').at(-1)!
    expect(lastPractice.tasks[0].kind).toBe('mock')
  })

  it('1日の学習時間はおおむね設定どおり', () => {
    for (const day of plan.filter((d) => d.phase !== 'final')) {
      const total = day.tasks.reduce((s, t) => s + t.minutes, 0)
      expect(total).toBeGreaterThanOrEqual(110)
      expect(total).toBeLessThanOrEqual(135)
    }
  })

  it('タスクIDは一意で、再生成しても同じ', () => {
    const ids = plan.flatMap((d) => d.tasks.map((t) => t.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(generatePlan(settings).flatMap((d) => d.tasks.map((t) => t.id))).toEqual(ids)
  })

  it('受験日が開始日以前なら空', () => {
    expect(generatePlan({ ...settings, examDate: '2026-12-07' })).toEqual([])
  })

  it('短期間でも破綻しない', () => {
    expect(generatePlan({ ...settings, examDate: '2026-12-08' })).toHaveLength(1)
    const short = generatePlan({ ...settings, examDate: '2026-12-12' })
    expect(short).toHaveLength(5)
    expect(short.at(-1)!.phase).toBe('final')
  })
})

describe('summarizeProgress', () => {
  const plan = generatePlan(settings)
  it('完了数と遅れを数える', () => {
    const done = { [plan[0].tasks[0].id]: true as const }
    const s = summarizeProgress(plan, done, '2026-12-08')
    expect(s.doneTasks).toBe(1)
    expect(s.overdueTasks).toBe(plan[0].tasks.length - 1)
    expect(s.percent).toBe(Math.floor((1 / s.totalTasks) * 100))
  })
})
