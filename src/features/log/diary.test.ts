import { describe, expect, it } from 'vitest'
import { mergeDiary, setDiary, type Diary } from './diary'
import { mergeSnapshots } from '../../lib/sync/merge'

const D = '2026-12-07'

describe('diary', () => {
  it('同じ内容なら書き換えない', () => {
    const d = setDiary({}, D, 'がんばった', new Date('2026-12-07T10:00:00Z'))
    expect(setDiary(d, D, 'がんばった')).toBe(d)
  })

  it('時計が遅れた端末で書き直しても、後から書いた方が残る', () => {
    const a = setDiary({}, D, '最初', new Date('2026-12-07T10:00:00Z'))
    const b = setDiary(a, D, '書き直し', new Date('2026-12-07T09:00:00Z'))
    expect(mergeDiary(a, b)[D].text).toBe('書き直し')
    expect(mergeDiary(b, a)[D].text).toBe('書き直し')
  })

  it('日付ごとに合わせ、空にした日も残す', () => {
    const a: Diary = { '2026-12-07': { text: 'A', at: '2026-12-07T10:00:00Z' } }
    const b: Diary = setDiary({ '2026-12-07': { text: 'A', at: '2026-12-07T10:00:00Z' } }, '2026-12-07', '', new Date('2026-12-07T11:00:00Z'))
    const c: Diary = { '2026-12-08': { text: 'C', at: '2026-12-08T10:00:00Z' } }
    const m = mergeDiary(mergeDiary(a, b), c)
    expect(m['2026-12-07'].text).toBe('')
    expect(m['2026-12-08'].text).toBe('C')
  })

  it('長すぎる文は切る', () => {
    expect(setDiary({}, D, 'あ'.repeat(500))[D].text).toHaveLength(200)
  })

  it('同期で両方の端末の日記を残す', () => {
    const m = mergeSnapshots(
      { version: 1, data: { diary: { [D]: { text: 'PC', at: 't1' } } }, updatedAt: { diary: 't1' } },
      { version: 1, data: { diary: { '2026-12-08': { text: 'スマホ', at: 't2' } } }, updatedAt: { diary: 't2' } },
    )
    expect(Object.keys(m.data.diary as Diary).sort()).toEqual([D, '2026-12-08'])
  })
})

describe('mergeDiary の同時刻', () => {
  it('同時刻でもどちらの順で合わせても同じ結果になる', () => {
    const a: Diary = { [D]: { text: 'A', at: 't' } }
    const b: Diary = { [D]: { text: 'B', at: 't' } }
    expect(mergeDiary(a, b)).toEqual(mergeDiary(b, a))
  })
})
