import { describe, expect, it } from 'vitest'
import { datasetA, datasetB, datasetC } from '../data/closing/datasets'
import { computeClosing } from '../data/closing/engine'
import { worksheets } from '../data/worksheets'
import type { JournalLine } from './journal'
import { buildLedger, isMemoTouched, MEMO_ROWS, memoChanges, readMemo, sumCells } from './closingMemo'
import { collectBlanks, countUnfilled, hasWorksheetInput, isWorksheetTouched, type ClosingInfo, type WorksheetAnswers } from './worksheet'

const closings = worksheets.filter((w) => w.part === '第3問')

/** 正しい整理仕訳をすべてメモした状態 */
function correctMemos(closing: ClosingInfo): WorksheetAnswers {
  const answers: WorksheetAnswers = {}
  const lines = (ls: JournalLine[]) =>
    Array.from({ length: MEMO_ROWS }, (_, i) => ({ account: ls[i]?.account ?? '', amount: ls[i] ? ls[i].amount.toLocaleString('ja-JP') : '' }))
  closing.adjustments.forEach((a, i) => {
    const next = { debit: lines(a.entry.debit), credit: lines(a.entry.credit) }
    for (const [id, v] of memoChanges(i, readMemo(answers, i), next)) answers[id] = v
    expect(readMemo(answers, i)).toEqual(next)
  })
  return answers
}

describe('整理仕訳のメモ', () => {
  it('第3問はすべてスマホ用の資料を持つ', () => {
    expect(closings.length).toBeGreaterThan(0)
    expect(closings.every((w) => w.closing)).toBe(true)
  })

  it.each([datasetA, datasetB, datasetC].map((d, i) => [i, d] as const))('資料%i: 整理仕訳がメモの行数に収まる', (_, ds) => {
    for (const a of ds.adjustments) {
      expect(a.entry.debit.length).toBeLessThanOrEqual(MEMO_ROWS)
      expect(a.entry.credit.length).toBeLessThanOrEqual(MEMO_ROWS)
    }
  })

  it.each([datasetA, datasetB, datasetC].map((d, i) => [i, d] as const))('資料%i: 正しくメモすると、決算整理後の残高・修正記入・当期純利益が解答と一致する', (_, ds) => {
    const r = computeClosing(ds)
    const closing: ClosingInfo = { form: 'worksheet8', period: ds.period, preTB: ds.preTB, adjustments: ds.adjustments, accounts: r.accounts }
    const ledger = buildLedger(closing, correctMemos(closing))
    expect(ledger.accounts.size).toBe(r.accounts.length)
    for (const a of ledger.accounts.values()) {
      expect([a.account, a.after, a.debit, a.credit]).toEqual([
        a.account,
        r.balance.get(a.account),
        r.adjDebit.get(a.account) ?? 0,
        r.adjCredit.get(a.account) ?? 0,
      ])
    }
    expect([ledger.revenue, ledger.expense]).toEqual([r.revenue, r.expense])
  })

  it.each(closings.map((w) => [w.title, w] as const))('%s: 残高から入れる欄は、正しくメモすれば正解になる', (_, w) => {
    const ledger = buildLedger(w.closing!, correctMemos(w.closing!))
    for (const b of collectBlanks(w)) {
      if (b.kind !== 'number') continue
      if (b.source) expect([b.id, Math.abs(ledger.accounts.get(b.source)!.after)]).toEqual([b.id, b.answer])
      if (b.calc === 'netIncome') expect(ledger.revenue - ledger.expense).toBe(b.answer)
    }
  })

  it('科目か金額が欠けた行は残高に反映しない', () => {
    const closing = closings[0].closing!
    const empty = readMemo({}, 0)
    const half = { ...empty, debit: [{ account: '現金', amount: '' }, { account: '', amount: '500' }, empty.debit[2]] }
    const answers = Object.fromEntries(memoChanges(0, empty, half))
    expect(isMemoTouched(readMemo(answers, 0))).toBe(true)
    expect(buildLedger(closing, answers).accounts.get('現金')).toMatchObject({ debit: 0, credit: 0 })
  })

  it('メモだけなら解答した扱いにしないが、入力途中としては保存する', () => {
    const answers = correctMemos(closings[0].closing!)
    expect(isWorksheetTouched(answers)).toBe(false)
    expect(hasWorksheetInput(answers)).toBe(true)
    expect(countUnfilled(closings[0], answers)).toBe(collectBlanks(closings[0]).length)
  })

  it('精算表の未記入は行単位で数える', () => {
    const w = closings.find((x) => x.closing!.form === 'worksheet8')!
    const blanks = collectBlanks(w)
    const rows = new Set(blanks.map((b) => b.group)).size
    expect(countUnfilled(w, {})).toBe(rows)
    expect(countUnfilled(w, { [blanks[0].id]: '100' })).toBe(rows - 1)
  })
})

describe('sumCells', () => {
  it('合計と未入力の数を返す', () => {
    expect(sumCells([100, '1,000', '', undefined])).toEqual({ total: 1100, missing: 2 })
  })
})
