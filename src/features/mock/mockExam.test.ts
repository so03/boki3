import { describe, expect, it } from 'vitest'
import { buildMockExam, formatClock, totalScore } from './mockExam'

function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

describe('buildMockExam', () => {
  it('本試験と同じ構成で配点の合計が100点', () => {
    for (let s = 1; s <= 20; s++) {
      const m = buildMockExam(seeded(s))
      expect(m.part1).toHaveLength(15)
      expect(new Set(m.part1.map((q) => q.id)).size).toBe(15)
      const perTopic = new Map<string, number>()
      for (const q of m.part1) perTopic.set(q.topicId, (perTopic.get(q.topicId) ?? 0) + 1)
      expect(Math.max(...perTopic.values())).toBeLessThanOrEqual(3)
      expect(m.part2).toHaveLength(2)
      expect(m.part2.every((w) => w.part === '第2問')).toBe(true)
      expect(m.part3.part).toBe('第3問')
      expect(15 * 3 + m.part2.reduce((s, w) => s + w.maxScore, 0) + m.part3.maxScore).toBe(100)
    }
  })
})

describe('totalScore', () => {
  it('70点以上で合格', () => {
    expect(totalScore(15, [10, 10], 35)).toEqual({ part1: 45, part2: 20, part3: 35, total: 100, passed: true })
    expect(totalScore(10, [5, 5], 30).total).toBe(70)
    expect(totalScore(10, [5, 5], 29).passed).toBe(false)
  })
  it('時計表示', () => {
    expect(formatClock(3600)).toBe('60:00')
    expect(formatClock(65)).toBe('1:05')
    expect(formatClock(-3)).toBe('0:00')
  })
})
