import { describe, expect, it } from 'vitest'
import { collectBlanks, gradeWorksheet, type WorksheetAnswers } from '../../lib/worksheet'
import { buildAdjustedTB, buildStatements, buildWorksheet8, computeClosing, type ClosingDataset } from './engine'
import { datasetA, datasetB, datasetC } from './datasets'

const sets: [string, ClosingDataset][] = [
  ['A', datasetA],
  ['B', datasetB],
  ['C', datasetC],
]

describe.each(sets)('資料%s', (_, ds) => {
  const r = computeClosing(ds)
  it('前T/Bの貸借が一致', () => {
    expect(ds.preTB.reduce((s, x) => s + (x[1] ?? 0), 0)).toBe(ds.preTB.reduce((s, x) => s + (x[2] ?? 0), 0))
  })
  it('整理仕訳はそれぞれ貸借一致', () => {
    for (const a of ds.adjustments) {
      const d = a.entry.debit.reduce((s, l) => s + l.amount, 0)
      const c = a.entry.credit.reduce((s, l) => s + l.amount, 0)
      expect(d).toBe(c)
    }
  })
  it('整理後の残高合計がゼロ（貸借一致）で、仮勘定が残らない', () => {
    expect([...r.balance.values()].reduce((s, v) => s + v, 0)).toBe(0)
    for (const a of ['現金過不足', '仮払金', '仮払消費税', '仮受消費税', '仮払法人税等']) {
      expect(r.balance.get(a) ?? 0).toBe(0)
    }
    for (const [a, v] of r.balance) {
      // 区分どおりの側に残高がある（当座預金の貸方残高などが残っていない）
      if (v === 0) continue
      const credit = ['貸倒引当金', '備品減価償却累計額', '建物減価償却累計額'].includes(a)
      expect({ a, ok: credit ? v < 0 : true }).toEqual({ a, ok: true })
    }
  })
  it.each([
    ['後T/B', buildAdjustedTB],
    ['精算表', buildWorksheet8],
    ['財務諸表', buildStatements],
  ] as const)('%s: 正解を入れると満点', (name, build) => {
    if (name === '財務諸表' && ds === datasetC) {
      // 受取手形にも貸倒引当金を設定する資料は財務諸表に未対応
      expect(() => build(ds, { id: 'x', title: 'x', topicId: 'closing' })).toThrow()
      return
    }
    const ws = build(ds, { id: 'x', title: 'x', topicId: 'closing' })
    const answers: WorksheetAnswers = {}
    for (const b of collectBlanks(ws)) answers[b.id] = b.kind === 'number' ? String(b.answer) : b.answer
    expect(gradeWorksheet(ws, answers).score).toBe(35)
  })
})

describe('計算結果', () => {
  it('資料A: 純利益 113,000', () => expect(computeClosing(datasetA).netIncome).toBe(113000))
  it('資料B: 法人税等は税引前利益の30%', () => {
    const r = computeClosing(datasetB)
    const tax = r.balance.get('法人税、住民税及び事業税')!
    expect(tax).toBe(Math.floor((r.netIncome + tax) * 0.3))
    expect(r.netIncome).toBe(55300)
  })
  it('資料C: 純利益', () => {
    const r = computeClosing(datasetC)
    expect(r.revenue).toBe(1630000 + 6000)
    expect(r.netIncome).toBe(80000)
  })
  it('財務諸表: 貸借対照表の合計が一致し、繰越利益剰余金に純利益が加わる', () => {
    const ws = buildStatements(datasetB, { id: 'x', title: 'x', topicId: 'statements' })
    const b = Object.fromEntries(collectBlanks(ws).map((x) => [x.id, x.kind === 'number' ? x.answer : 0]))
    expect(b['bs-資産合計']).toBe(b['bs-負債純資産合計'])
    expect(b['bs-繰越利益剰余金']).toBe(554000 + 55300)
    expect(b['bs-前払費用']).toBeUndefined()
    expect(b['bs-未収収益']).toBe(6000)
    expect(b['bs-未払費用']).toBe(3000)
    // 当座借越は借入金に含める
    expect(b['bs-借入金']).toBe(430000)
  })
  it('財務諸表: 整理前の繰越利益剰余金が0でも、純利益を加えた行を載せて貸借が一致する', () => {
    const ds: ClosingDataset = {
      ...datasetB,
      preTB: datasetB.preTB.flatMap(([a, d, c]): ClosingDataset['preTB'] =>
        // 繰越利益剰余金を資本金に寄せて、前T/Bから外す
        a === '繰越利益剰余金' ? [] : a === '資本金' ? [[a, d, (c ?? 0) + 554000]] : [[a, d, c]],
      ),
    }
    const ws = buildStatements(ds, { id: 'x', title: 'x', topicId: 'statements' })
    const b = Object.fromEntries(collectBlanks(ws).map((x) => [x.id, x.kind === 'number' ? x.answer : 0]))
    expect(b['bs-繰越利益剰余金']).toBe(55300)
    expect(b['bs-資産合計']).toBe(b['bs-負債純資産合計'])
  })

  it('貸借対照表の控除額（△）の欄だけが△付きの記入を受け付ける', () => {
    const ws = buildStatements(datasetB, { id: 'x', title: 'x', topicId: 'statements' })
    const blanks = collectBlanks(ws).filter((x) => x.kind === 'number')
    expect(blanks.filter((x) => x.kind === 'number' && x.deduction).map((x) => x.id).sort()).toEqual(
      blanks.filter((x) => x.id === 'bs-貸倒引当金' || x.id.endsWith('減価償却累計額')).map((x) => x.id).sort(),
    )
  })

  it('貸借対照表は 流動→固定、負債→純資産 の順', () => {
    const ws = buildStatements(datasetB, { id: 'x', title: 'x', topicId: 'statements' })
    const t = ws.blocks.filter((x) => x.type === 'table').at(-1)!
    if (t.type !== 'table') throw new Error()
    const label = (c: unknown) => (typeof c === 'string' ? c : '')
    const left = t.rows.map((r) => label(r[0])).filter(Boolean)
    const right = t.rows.map((r) => label(r[2])).filter(Boolean)
    expect(left.indexOf('貯蔵品')).toBeLessThan(left.findIndex((x) => x.startsWith('建物')))
    expect(right.indexOf('未払法人税等')).toBeLessThan(right.indexOf('資本金'))
    expect(right.filter((x) => x !== '合計').at(-1)).toBe('繰越利益剰余金')
  })
})
