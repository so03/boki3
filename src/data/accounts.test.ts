import { describe, expect, it } from 'vitest'
import { accountCategory, categoryFromLabel, UNCATEGORIZED_ACCOUNTS } from './accounts'
import * as datasets from './closing/datasets'
import { computeClosing, kindOf, type ClosingDataset } from './closing/engine'
import { journalQuestions } from './journalQuestions'
import { lessons } from './lessons'

function usedAccounts(): Set<string> {
  const s = new Set<string>()
  for (const q of journalQuestions) {
    q.accounts.forEach((a) => s.add(a))
    for (const l of [...q.answer.debit, ...q.answer.credit]) s.add(l.account)
  }
  for (const l of lessons)
    for (const sec of l.sections)
      for (const b of sec.blocks) if (b.kind === 'entry') for (const [a] of [...b.debit, ...b.credit]) s.add(a)
  return s
}

describe('accounts', () => {
  it('問題・教科書の仕訳例に出てくる科目はすべて区分が登録されている', () => {
    const missing = [...usedAccounts()].filter((a) => !accountCategory(a) && !UNCATEGORIZED_ACCOUNTS.includes(a))
    expect(missing).toEqual([])
  })

  it('代表的な科目の区分', () => {
    expect(accountCategory('繰越利益剰余金')).toEqual({ category: 'equity' })
    expect(accountCategory('利益準備金')).toEqual({ category: 'equity' })
    expect(accountCategory('未払配当金')).toEqual({ category: 'liability' })
    expect(accountCategory('普通預金')).toEqual({ category: 'asset' })
    expect(accountCategory('貸倒引当金')).toEqual({ category: 'asset', contra: true })
    expect(accountCategory('普通預金A銀行')).toEqual({ category: 'asset' })
    expect(accountCategory('損益')).toBeUndefined()
    expect(accountCategory('現金過不足')).toBeUndefined()
  })

  it('区分名からの変換', () => {
    expect(categoryFromLabel('純資産')).toBe('equity')
    expect(categoryFromLabel('資産（債権）')).toBeUndefined()
  })

  it('第3問の自動計算（engine）の区分と食い違わない', () => {
    for (const ds of Object.values(datasets) as ClosingDataset[]) {
      for (const a of computeClosing(ds).accounts) {
        if (a === '現金過不足') continue
        const kind = kindOf(a)
        const info = accountCategory(a)
        expect(info, a).toBeDefined()
        if (kind === 'contra') expect(info, a).toEqual({ category: 'asset', contra: true })
        else expect(info?.category, a).toBe(kind)
      }
    }
  })
})
