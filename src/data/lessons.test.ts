import { describe, expect, it } from 'vitest'
import { lessons } from './lessons'
import { topics } from './topics'

describe('lessons', () => {
  it('論点マスタと同じ順で1対1に対応する', () => {
    expect(lessons.map((l) => l.topicId)).toEqual(topics.map((t) => t.id))
  })

  it('各レッスンに本文・まとめ・確認問題がある', () => {
    for (const l of lessons) {
      expect(l.intro.length, l.topicId).toBeGreaterThan(0)
      expect(l.sections.length, l.topicId).toBeGreaterThan(0)
      expect(l.summary.length, l.topicId).toBeGreaterThan(0)
      expect(l.checks.length, l.topicId).toBeGreaterThan(0)
      for (const s of l.sections) expect(s.blocks.length, `${l.topicId}: ${s.heading}`).toBeGreaterThan(0)
    }
  })

  it('仕訳例は借方合計と貸方合計が一致し、金額は正の整数', () => {
    for (const l of lessons) {
      for (const s of l.sections) {
        for (const b of s.blocks) {
          if (b.kind !== 'entry') continue
          const label = `${l.topicId}: ${b.caption ?? s.heading}`
          const rows = [...b.debit, ...b.credit]
          expect(b.debit.length, label).toBeGreaterThan(0)
          expect(b.credit.length, label).toBeGreaterThan(0)
          for (const [account, amount] of rows) {
            expect(account.trim(), label).not.toBe('')
            expect(Number.isInteger(amount) && amount > 0, label).toBe(true)
          }
          const sum = (r: typeof rows) => r.reduce((t, [, a]) => t + a, 0)
          expect(sum(b.debit), label).toBe(sum(b.credit))
        }
      }
    }
  })

  it('表の各行は見出しと同じ列数', () => {
    for (const l of lessons)
      for (const s of l.sections)
        for (const b of s.blocks)
          if (b.kind === 'table') for (const r of b.rows) expect(r.length, `${l.topicId}: ${s.heading}`).toBe(b.head.length)
  })

  it('太字の記号 ** は対になっている', () => {
    const texts: string[] = []
    for (const l of lessons) {
      texts.push(l.intro, ...l.summary, ...l.checks.flatMap((c) => [c.q, c.a]))
      for (const s of l.sections)
        for (const b of s.blocks) {
          if (b.kind === 'p' || b.kind === 'point' || b.kind === 'caution') texts.push(b.text)
          if (b.kind === 'list') texts.push(...b.items)
          if (b.kind === 'table') texts.push(...b.rows.flat())
          if (b.kind === 'entry') texts.push(b.caption ?? '', b.note ?? '')
        }
    }
    for (const t of texts) expect((t.match(/\*\*/g) ?? []).length % 2, t).toBe(0)
  })
})
