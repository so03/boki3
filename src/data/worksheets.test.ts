import { describe, expect, it } from 'vitest'
import { collectBlanks, gradeWorksheet, type WorksheetAnswers } from '../lib/worksheet'
import { topics } from './topics'
import { worksheets } from './worksheets'

/** 正解をそのまま入力した解答 */
function perfectAnswers(ws: (typeof worksheets)[number]): WorksheetAnswers {
  const a: WorksheetAnswers = {}
  for (const b of collectBlanks(ws)) a[b.id] = b.kind === 'number' ? b.answer.toLocaleString('ja-JP') : b.answer
  return a
}

describe('第2問・第3問の問題データ', () => {
  it('IDが一意', () => {
    const ids = worksheets.map((w) => w.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it.each(worksheets.map((w) => [w.id, w] as const))('%s: 整合性', (_, ws) => {
    expect(topics.some((t) => t.id === ws.topicId)).toBe(true)
    const blanks = collectBlanks(ws)
    expect(blanks.length).toBeGreaterThan(0)
    expect(new Set(blanks.map((b) => b.id)).size).toBe(blanks.length)
    for (const b of blanks) if (b.kind === 'choice') expect(b.options).toContain(b.answer)
    expect(gradeWorksheet(ws, perfectAnswers(ws)).score).toBe(ws.maxScore)
  })

  it('決算整理後残高試算表は貸借が一致し、純利益が収益−費用に等しい', () => {
    const ws = worksheets.find((w) => w.id === 'q3-atb-1')!
    const table = ws.blocks.filter((b) => b.type === 'table')[1]
    if (table.type !== 'table') throw new Error()
    const val = (c: unknown) => (typeof c === 'number' ? c : c && typeof c === 'object' && 'answer' in c ? Number(c.answer) : 0)
    const body = table.rows.slice(0, -1)
    const debit = body.reduce((s, r) => s + val(r[0]), 0)
    const credit = body.reduce((s, r) => s + val(r[2]), 0)
    expect(debit).toBe(credit)
    expect(val(table.rows.at(-1)![0])).toBe(debit)
    const revenue = body.filter((r) => ['売上', '受取手数料'].includes(r[1] as string)).reduce((s, r) => s + val(r[2]), 0)
    const expenseNames = ['仕入', '給料', '支払家賃', '保険料', '通信費', '貸倒引当金繰入', '減価償却費', '支払利息', '雑損']
    const expense = body.filter((r) => expenseNames.includes(r[1] as string)).reduce((s, r) => s + val(r[0]), 0)
    expect(revenue - expense).toBe(113000)
  })

  it('決算整理前残高試算表の貸借が一致', () => {
    const ws = worksheets.find((w) => w.id === 'q3-atb-1')!
    const t = ws.blocks.find((b) => b.type === 'table')!
    if (t.type !== 'table') throw new Error()
    const body = t.rows.slice(0, -1)
    const sum = (i: number) => body.reduce((s, r) => s + (typeof r[i] === 'number' ? (r[i] as number) : 0), 0)
    expect(sum(0)).toBe(sum(2))
    expect(t.rows.at(-1)![0]).toBe(sum(0))
  })
})
