import { describe, expect, it } from 'vitest'
import { collectBlanks, gradeWorksheet, isWorksheetTouched, type Worksheet } from './worksheet'

const ws: Worksheet = {
  id: 't',
  part: '第2問',
  topicId: 'basics',
  title: 't',
  maxScore: 10,
  explanation: [],
  blocks: [
    {
      type: 'table',
      header: ['a', 'b'],
      rows: [
        [{ id: 'n', kind: 'number', answer: 1000 }, 'x'],
        [{ id: 'c1', kind: 'check', answer: true, group: 'g' }, { id: 'c2', kind: 'check', answer: false, group: 'g' }],
      ],
    },
    { type: 'cloze', parts: ['文', { id: 's', kind: 'choice', answer: '損益', options: ['損益', '残高'] }] },
  ],
}

describe('gradeWorksheet', () => {
  it('空欄を集める', () => expect(collectBlanks(ws).map((b) => b.id)).toEqual(['n', 'c1', 'c2', 's']))
  it('全問正解で満点', () => {
    expect(gradeWorksheet(ws, { n: '1,000', c1: true, s: '損益' }).score).toBe(10)
  })
  it('グループは全部正しいときだけ正解', () => {
    const r = gradeWorksheet(ws, { n: '1000', c1: true, c2: true, s: '損益' })
    expect(r.blankResults.c1).toBe(true)
    expect(r.blankResults.c2).toBe(false)
    expect(r.correctUnits).toBe(2)
    expect(r.totalUnits).toBe(3)
    expect(r.score).toBe(6)
  })
  it('△・マイナス付きの金額は控除額の欄でだけ受け付ける', () => {
    expect(gradeWorksheet(ws, { n: '△1,000', c1: true, s: '損益' }).score).toBeLessThan(10)
    expect(gradeWorksheet(ws, { n: '-1000', c1: true, s: '損益' }).score).toBeLessThan(10)
    const d: Worksheet = {
      ...ws,
      blocks: [{ type: 'table', header: ['a'], rows: [[{ id: 'd', kind: 'number', answer: 1000, deduction: true }]] }],
    }
    expect(gradeWorksheet(d, { d: '△1,000' }).score).toBe(d.maxScore)
    expect(gradeWorksheet(d, { d: '-1000' }).score).toBe(d.maxScore)
    expect(gradeWorksheet(d, { d: '1,000' }).score).toBe(d.maxScore)
    expect(gradeWorksheet(d, { d: '－１０００' }).score).toBe(d.maxScore)
  })
  it('答えが0の欄は空欄で正解', () => {
    const z: Worksheet = { ...ws, blocks: [{ type: 'table', header: ['a'], rows: [[{ id: 'z', kind: 'number', answer: 0 }]] }] }
    expect(gradeWorksheet(z, {}).score).toBe(10)
    expect(gradeWorksheet(z, { z: '0' }).score).toBe(10)
    expect(gradeWorksheet(z, { z: '5' }).score).toBe(0)
  })
  it('未解答は0点', () => expect(gradeWorksheet(ws, {}).score).toBe(0))
})

describe('isWorksheetTouched', () => {
  it('空欄・空白・未チェックだけなら未着手とみなす', () => {
    expect(isWorksheetTouched(undefined)).toBe(false)
    expect(isWorksheetTouched({ a: '', b: '  ', c: false })).toBe(false)
    expect(isWorksheetTouched({ a: '100' })).toBe(true)
    expect(isWorksheetTouched({ c: true })).toBe(true)
  })
})
