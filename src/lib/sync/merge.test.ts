import { describe, expect, it } from 'vitest'
import {
  mergeLessonsRead,
  mergeMockRecords,
  mergeRecords,
  mergeSnapshots,
  mergeWorksheetRecords,
  stableStringify,
  type Snapshot,
} from './merge'
import type { MockRecord } from '../../features/mock/mockExam'

const rec = (attempts: number, lastAt: string, lastCorrect = true) => ({
  attempts,
  correct: lastCorrect ? attempts : 0,
  lastCorrect,
  lastAt,
})

describe('mergeRecords', () => {
  it('両端末の問題を合わせ、同じ問題は解答回数の多い方を採用する', () => {
    const a = { q1: rec(3, '2026-12-01T00:00:00Z'), q2: rec(1, '2026-12-01T00:00:00Z') }
    const b = { q1: rec(1, '2026-12-05T00:00:00Z', false), q3: rec(2, '2026-12-02T00:00:00Z') }
    const m = mergeRecords(a, b)
    expect(Object.keys(m).sort()).toEqual(['q1', 'q2', 'q3'])
    expect(m.q1).toBe(a.q1)
  })

  it('解答回数が同じなら最後に解いた方を採用する', () => {
    const a = { q1: rec(2, '2026-12-01T00:00:00Z') }
    const b = { q1: rec(2, '2026-12-03T00:00:00Z', false) }
    expect(mergeRecords(a, b).q1).toBe(b.q1)
    expect(mergeRecords(b, a).q1).toBe(b.q1)
  })
})

describe('mergeWorksheetRecords', () => {
  it('最高点は両端末の高い方を残す', () => {
    const a = { w1: { attempts: 3, lastScore: 10, bestScore: 12, lastAt: '2026-12-01' } }
    const b = { w1: { attempts: 1, lastScore: 20, bestScore: 20, lastAt: '2026-12-02' } }
    expect(mergeWorksheetRecords(a, b).w1).toEqual({ attempts: 3, lastScore: 10, bestScore: 20, lastAt: '2026-12-01' })
  })
})

describe('mergeMockRecords', () => {
  it('同じ日時の記録は1つにして古い順に並べる', () => {
    const m = (at: string) => ({ at }) as MockRecord
    const out = mergeMockRecords([m('2026-12-03'), m('2026-12-01')], [m('2026-12-01'), m('2026-12-02')])
    expect(out.map((r) => r.at)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
  })
})

describe('mergeSnapshots', () => {
  const snap = (data: Snapshot['data'], updatedAt: Snapshot['updatedAt'] = {}): Snapshot => ({
    version: 1,
    data,
    updatedAt,
  })

  it('設定と計画のチェックは最後に変更した方を採用する', () => {
    const local = snap({ settings: { a: 1 }, done: { t1: true } }, { settings: '2026-12-05', done: '2026-12-01' })
    const remote = snap({ settings: { a: 2 }, done: {} }, { settings: '2026-12-02', done: '2026-12-03' })
    const m = mergeSnapshots(local, remote)
    expect(m.data.settings).toEqual({ a: 1 })
    expect(m.data.done).toEqual({})
    expect(m.updatedAt).toEqual({ settings: '2026-12-05', done: '2026-12-03' })
  })

  it('変更日時が記録されていない初期値は、同期先の値に負ける', () => {
    const local = snap({ settings: { a: 'default' } })
    const remote = snap({ settings: { a: 'custom' } }, { settings: '2026-12-01' })
    expect(mergeSnapshots(local, remote).data.settings).toEqual({ a: 'custom' })
  })

  it('片方にしかないデータはそのまま残す', () => {
    const local = snap({ records: { q1: rec(1, 'x') } })
    const remote = snap({ mockRecords: [] }, { mockRecords: '2026-12-01' })
    const m = mergeSnapshots(local, remote)
    expect(m.data).toEqual({ records: { q1: rec(1, 'x') }, mockRecords: [] })
    expect(m.updatedAt).toEqual({ mockRecords: '2026-12-01' })
  })

  it('同じデータ同士を合わせても変わらない（不要な書き込みをしない）', () => {
    const s = snap(
      { settings: { a: 1 }, records: { q1: rec(1, 'x') }, mockRecords: [{ at: '1' } as MockRecord] },
      { settings: '2026-12-01', records: '2026-12-01' },
    )
    expect(stableStringify(mergeSnapshots(s, s))).toBe(stableStringify(s))
  })
})

describe('stableStringify', () => {
  it('キーの順序が違っても同じ文字列になる', () => {
    expect(stableStringify({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(stableStringify({ a: [{ c: 3, d: 2 }], b: 1 }))
  })
})

describe('mergeSnapshots（計画の整合）', () => {
  const plan = (examDate: string) => ({ startDate: '2026-12-07', examDate, minutesPerDay: 120 })

  it('計画の日付が違えば、採用した設定と同じ側のチェック状況を使う', () => {
    const local = { version: 1 as const, data: { settings: plan('2027-01-10'), done: {} }, updatedAt: { settings: '2026-12-08', done: '2026-12-08' } }
    const remote = { version: 1 as const, data: { settings: plan('2027-01-06'), done: { old: true } }, updatedAt: { settings: '2026-12-01', done: '2026-12-09' } }
    const m = mergeSnapshots(local, remote)
    expect(m.data.settings).toEqual(plan('2027-01-10'))
    expect(m.data.done).toEqual({})
  })

  it('同期先にある未知のキーは消さない', () => {
    const remote = { version: 1 as const, data: { notes: 'x' } as Snapshot['data'], updatedAt: {} }
    expect(mergeSnapshots({ version: 1, data: {}, updatedAt: {} }, remote).data).toEqual({ notes: 'x' })
  })
})

describe('mergeLessonsRead', () => {
  it('両方の端末の読了を残し、同じ章は早い日付を採用する', () => {
    expect(mergeLessonsRead({ basics: '2026-12-08', cash: '2026-12-09' }, { cash: '2026-12-08', closing: '2026-12-10' })).toEqual({
      basics: '2026-12-08',
      cash: '2026-12-08',
      closing: '2026-12-10',
    })
  })
})
