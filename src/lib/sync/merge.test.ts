import { describe, expect, it } from 'vitest'
import {
  mergeDone,
  mergeLessonsRead,
  mergeMockRecords,
  mergeRecords,
  mergeSnapshots,
  mergeWorksheetRecords,
  nextChangedAt,
  stableStringify,
  type Snapshot,
} from './merge'
import type { MockRecord } from '../../features/mock/mockExam'
import { recordAnswer, type Records } from '../../features/drill/records'
import { recordWorksheet } from '../../features/worksheet/records'

const rec = (attempts: number, lastAt: string, lastCorrect = true) => ({
  attempts,
  correct: lastCorrect ? attempts : 0,
  lastCorrect,
  lastAt,
})

describe('mergeRecords', () => {
  it('両端末の問題を合わせる', () => {
    const a = { q1: rec(3, '2026-12-01T00:00:00Z'), q2: rec(1, '2026-12-01T00:00:00Z') }
    const b = { q1: rec(3, '2026-12-01T00:00:00Z'), q3: rec(2, '2026-12-02T00:00:00Z') }
    const m = mergeRecords(a, b)
    expect(Object.keys(m).sort()).toEqual(['q1', 'q2', 'q3'])
    expect(m.q1).toBe(a.q1)
    expect(m.q3).toBe(b.q3)
  })

  it('同期前に両方の端末で解いた回数がどちらも残る', () => {
    // 同期済みの記録（2回解いて1回正解）から、PCで2回・スマホで1回解いた
    const base: Records = { q1: { attempts: 2, correct: 1, lastCorrect: true, lastAt: 't1' } }
    let pc = recordAnswer(base, 'q1', true, 't2', 'pc')
    pc = recordAnswer(pc, 'q1', true, 't3', 'pc')
    const phone = recordAnswer(base, 'q1', false, 't4', 'phone')
    const m = mergeRecords(pc, phone)
    expect(m.q1).toMatchObject({ attempts: 5, correct: 3, lastCorrect: false, lastAt: 't4' })
    expect(mergeRecords(phone, pc)).toEqual(m)
    // さらにPCで解いて同期し直しても二重に数えない
    const pc2 = recordAnswer(m, 'q1', true, 't5', 'pc')
    expect(mergeRecords(pc2, phone).q1).toMatchObject({ attempts: 6, correct: 4, lastAt: 't5' })
    expect(mergeRecords(pc2, m)).toEqual(pc2)
  })

  it('古い版のアプリが端末ごとの回数を消して足した記録と合わせても、二重に数えない', () => {
    const base: Records = { q1: { attempts: 3, correct: 3, lastCorrect: true, lastAt: 't1' } }
    const pc = recordAnswer(base, 'q1', false, 't2', 'pc') // 新しい版: {_:3, pc:1}
    // 古い版のスマホが同期済みの記録（計4回）に1回足した（端末ごとの回数は消える）
    const oldPhone: Records = { q1: { attempts: 5, correct: 4, lastCorrect: true, lastAt: 't3' } }
    expect(mergeRecords(pc, oldPhone).q1).toMatchObject({ attempts: 5, correct: 4, lastCorrect: true })
    expect(mergeRecords(oldPhone, pc)).toEqual(mergeRecords(pc, oldPhone))
    // 古い版の記録が同期前の古いものなら、新しい版の回数をそのまま使う
    expect(mergeRecords(pc, base).q1).toMatchObject({ attempts: 4, correct: 3 })
  })

  it('以前の版の記録同士は回数の多い方を採り、直近の正誤は最後に解いた方を採用する', () => {
    const a = { q1: rec(3, '2026-12-01T00:00:00Z') }
    const b = { q1: rec(2, '2026-12-03T00:00:00Z', false) }
    expect(mergeRecords(a, b).q1).toMatchObject({ attempts: 3, correct: 3, lastCorrect: false, lastAt: '2026-12-03T00:00:00Z' })
  })
})

describe('mergeWorksheetRecords', () => {
  it('解答回数は両端末の分を足し、前回の点数は最後に解いた方、最高点は高い方を残す', () => {
    const base = { w1: { attempts: 1, lastScore: 8, bestScore: 8, lastAt: '2026-12-01' } }
    let pc = recordWorksheet(base, 'w1', 10, '2026-12-02', 'pc')
    pc = recordWorksheet(pc, 'w1', 12, '2026-12-03', 'pc')
    const phone = recordWorksheet(base, 'w1', 20, '2026-12-04', 'phone')
    expect(mergeWorksheetRecords(pc, phone).w1).toMatchObject({ attempts: 4, lastScore: 20, bestScore: 20, lastAt: '2026-12-04' })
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

  it('設定は最後に変更した方を採用する', () => {
    const local = snap({ settings: { a: 1 } }, { settings: '2026-12-05' })
    const remote = snap({ settings: { a: 2 } }, { settings: '2026-12-02' })
    const m = mergeSnapshots(local, remote)
    expect(m.data.settings).toEqual({ a: 1 })
    expect(m.updatedAt).toEqual({ settings: '2026-12-05' })
  })

  it('計画のチェックは、別々の端末で付けたものがどちらも残る', () => {
    // PCで t1 を付けたあと、同期前にスマホで t2 を付けた（キー全体ではスマホの方が新しい）
    const local = snap(
      { done: { t1: '2026-12-07' }, doneChangedAt: { t1: '2026-12-07T01:00:00Z' } },
      { done: '2026-12-07T01:00:00Z', doneChangedAt: '2026-12-07T01:00:00Z' },
    )
    const remote = snap(
      { done: { t2: '2026-12-07' }, doneChangedAt: { t2: '2026-12-07T02:00:00Z' } },
      { done: '2026-12-07T02:00:00Z', doneChangedAt: '2026-12-07T02:00:00Z' },
    )
    const m = mergeSnapshots(local, remote)
    expect(m.data.done).toEqual({ t1: '2026-12-07', t2: '2026-12-07' })
    expect(m.data.doneChangedAt).toEqual({ t1: '2026-12-07T01:00:00Z', t2: '2026-12-07T02:00:00Z' })
    expect(m.updatedAt.done).toBe('2026-12-07T02:00:00Z')
    expect(mergeSnapshots(remote, local).data.done).toEqual(m.data.done)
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

describe('mergeDone', () => {
  it('チェックを外した操作も、後から行った方が伝わる', () => {
    const a = { t1: '2026-12-07' as const }
    const aAt = { t1: '2026-12-07T01:00:00Z' }
    const bAt = { t1: '2026-12-07T03:00:00Z' } // スマホで後から外した
    expect(mergeDone(a, aAt, {}, bAt)).toEqual({})
    expect(mergeDone({}, bAt, a, aAt)).toEqual({})
    // 外したあとに別の端末で付け直した
    expect(mergeDone(a, { t1: '2026-12-07T04:00:00Z' }, {}, bAt)).toEqual(a)
  })

  it('古い版のアプリが日時を残さずに外したチェックは、チェック状況全体を後から変更した方を採用する', () => {
    const at = { t1: '2026-12-07T01:00:00Z' }
    // 新しい版で付けたあと、古い版で外した（doneChangedAt は同期で受け取ったまま変わらない）
    expect(mergeDone({ t1: '2026-12-07' }, at, {}, at, false)).toEqual({})
    expect(mergeDone({}, at, { t1: '2026-12-07' }, at, true)).toEqual({})
  })

  it('付け外しの日時がない（以前の版の）チェックは、チェック状況全体を後から変更した方を採用する', () => {
    expect(mergeDone({ t1: true }, {}, {}, {}, false)).toEqual({})
    expect(mergeDone({ t1: true }, {}, {}, {}, true)).toEqual({ t1: true })
  })
})

describe('nextChangedAt', () => {
  it('この端末の時計が遅れていても、知っている最新の操作より後の日時にする', () => {
    const now = new Date('2026-12-07T09:55:00Z')
    expect(nextChangedAt({ t1: '2026-12-07T10:00:00.000Z' }, now)).toBe('2026-12-07T10:00:00.001Z')
    expect(nextChangedAt({ t1: '2026-12-07T09:00:00.000Z' }, now)).toBe('2026-12-07T09:55:00.000Z')
  })
})

describe('mergeLessonsRead', () => {
  it('両方の端末で読了にした章を残し、同じ章は早い日付を採用する', () => {
    const a = { basics: '2026-12-08', cash: '2026-12-09' }
    const aAt = { basics: '2026-12-08T01:00:00Z', cash: '2026-12-09T01:00:00Z' }
    const b = { cash: '2026-12-08', closing: '2026-12-10' }
    const bAt = { cash: '2026-12-08T01:00:00Z', closing: '2026-12-10T01:00:00Z' }
    expect(mergeLessonsRead(a, b, aAt, bAt)).toEqual({ basics: '2026-12-08', cash: '2026-12-08', closing: '2026-12-10' })
  })

  it('読了を外した操作も、後から行った方が伝わる', () => {
    const read = { cash: '2026-12-08' }
    const readAt = { cash: '2026-12-08T01:00:00Z' }
    const unreadAt = { cash: '2026-12-08T02:00:00Z' }
    expect(mergeLessonsRead(read, {}, readAt, unreadAt)).toEqual({})
    expect(mergeLessonsRead({}, read, unreadAt, readAt)).toEqual({})
    expect(mergeLessonsRead(read, {}, { cash: '2026-12-08T03:00:00Z' }, unreadAt)).toEqual(read)
  })

  it('日時がない（この版より前の）読了は、どちらかで読了なら残す', () => {
    expect(mergeLessonsRead({ basics: '2026-12-08' }, { cash: '2026-12-09' }, {}, {}, true)).toEqual({
      basics: '2026-12-08',
      cash: '2026-12-09',
    })
  })

  it('日時が同じなのに状態が違う（古い版で付け外しした）ときは、読了記録全体を後から変更した方を採用する', () => {
    const at = { cash: '2026-12-08T01:00:00Z' }
    expect(mergeLessonsRead({ cash: '2026-12-08' }, {}, at, at, false)).toEqual({})
    expect(mergeLessonsRead({ cash: '2026-12-08' }, {}, at, at, true)).toEqual({ cash: '2026-12-08' })
  })

  it('同期でも読了を外した操作が伝わる', () => {
    const at = '2026-12-08T01:00:00Z'
    const local = {
      version: 1 as const,
      data: { lessonsRead: {}, lessonsReadChangedAt: { cash: '2026-12-08T02:00:00Z' } },
      updatedAt: { lessonsRead: '2026-12-08T02:00:00Z', lessonsReadChangedAt: '2026-12-08T02:00:00Z' },
    }
    const remote = {
      version: 1 as const,
      data: { lessonsRead: { cash: '2026-12-08' }, lessonsReadChangedAt: { cash: at } },
      updatedAt: { lessonsRead: at, lessonsReadChangedAt: at },
    }
    expect(mergeSnapshots(local, remote).data.lessonsRead).toEqual({})
    expect(mergeSnapshots(remote, local).data.lessonsRead).toEqual({})
  })
})
