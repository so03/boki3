import { describe, expect, it } from 'vitest'
import { duplicateAccounts, sideTotal } from '../lib/journal'
import { journalQuestions } from './journalQuestions'
import { topics } from './topics'

describe('仕訳問題データ', () => {
  it('IDが一意', () => {
    const ids = journalQuestions.map((q) => q.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it.each(journalQuestions.map((q) => [q.id, q] as const))('%s: 整合性', (_, q) => {
    expect(topics.some((t) => t.id === q.topicId)).toBe(true)
    expect(sideTotal(q.answer.debit)).toBe(sideTotal(q.answer.credit))
    for (const line of [...q.answer.debit, ...q.answer.credit]) {
      expect(q.accounts).toContain(line.account)
      expect(line.amount).toBeGreaterThan(0)
    }
    expect(new Set(q.accounts).size).toBe(q.accounts.length)
    // 正解が同じ側に同じ科目を2行持つと、正しく答えても不正解になってしまう
    expect(duplicateAccounts(q.answer)).toEqual({ debit: [], credit: [] })
  })
  it('全論点に1問以上（試算表を除く）', () => {
    for (const t of topics.filter((t) => t.id !== 'trial-balance')) {
      expect(journalQuestions.some((q) => q.topicId === t.id)).toBe(true)
    }
  })
})
