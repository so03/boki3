import { beforeEach, describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { emptyDraft } from './journalDraft'
import { clearSessions, loadMockResult, restoreSession, saveMockResult, saveSession, withSession } from './session'

describe('演習の進み具合の保存', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    // Object.keys で保存したキーを列挙できるよう、プロパティとしても持たせる
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
        Object.defineProperty(storage, k, { value: v, enumerable: true, configurable: true })
      },
      removeItem: (k: string) => {
        store.delete(k)
        delete (storage as Record<string, unknown>)[k]
      },
    }
    globalThis.sessionStorage = storage as unknown as Storage
  })

  it('仕訳演習を始めるたびに別のIDを付け、付いていれば変えない', () => {
    const a = withSession({ mode: 'random', count: 15 })
    const b = withSession({ mode: 'random', count: 15 })
    expect(a.mode === 'random' && a.session).toBeTruthy()
    expect(a).not.toEqual(b)
    expect(withSession(a)).toBe(a)
    expect(withSession({ mode: 'worksheet', part: '第2問' })).toEqual({ mode: 'worksheet', part: '第2問' })
    expect(withSession({ mode: 'mock' })).toMatchObject({ mode: 'mock', session: expect.any(String) })
  })

  it('保存した問題と結果を復元する', () => {
    const [q1, q2] = journalQuestions
    saveSession('s1', { questionIds: [q1.id, q2.id], results: [true], index: 0 })
    // 解答済みの問題の解説を表示していたところから再開する
    expect(restoreSession('s1')).toEqual({ questions: [q1, q2], results: [true], index: 0 })
    const draft = emptyDraft()
    draft.debit[0] = { account: '現金', amount: '100' }
    saveSession('s1', { questionIds: [q1.id, q2.id], results: [true], index: 1, draft })
    expect(restoreSession('s1')).toEqual({ questions: [q1, q2], results: [true], index: 1, draft })
    expect(restoreSession('none')).toBeNull()
    expect(restoreSession(undefined)).toBeNull()
  })

  it('採点済みの模試を保存・読み込みできる', () => {
    saveMockResult('m1', { part1Ids: ['a'], part2Ids: ['b'], part3Id: 'c', drafts: [], wsAnswers: {}, record: { total: 80 } })
    expect(loadMockResult('m1')).toMatchObject({ part3Id: 'c', record: { total: 80 } })
    expect(loadMockResult('m2')).toBeNull()
    expect(loadMockResult(undefined)).toBeNull()
  })

  it('問題がなくなっていたら復元しない', () => {
    saveSession('s2', { questionIds: ['deleted'], results: [], index: 0 })
    expect(restoreSession('s2')).toBeNull()
  })

  it('形の壊れた保存内容は復元しない', () => {
    const [q1] = journalQuestions
    sessionStorage.setItem('boki3:drillSession:s3', JSON.stringify({ questionIds: [q1.id], results: [1], index: 1 }))
    expect(restoreSession('s3')).toBeNull()
    // 表示中の問題の位置がおかしければ未解答の問題から、行数の違う入力内容は捨てる
    const bad = { debit: [], credit: [] }
    sessionStorage.setItem('boki3:drillSession:s4', JSON.stringify({ questionIds: [q1.id], results: [], index: -1, draft: bad }))
    expect(restoreSession('s4')).toEqual({ questions: [q1], results: [], index: 0, draft: undefined })
  })

  it('保存する演習は直近の10件までにし、まとめて消せる', () => {
    const [q1] = journalQuestions
    for (let i = 0; i < 12; i++) saveSession(`k${i}`, { questionIds: [q1.id], results: [], index: 0 })
    expect(restoreSession('k0')).toBeNull()
    expect(restoreSession('k1')).toBeNull()
    expect(restoreSession('k2')).not.toBeNull()
    expect(restoreSession('k11')).not.toBeNull()
    clearSessions()
    expect(restoreSession('k11')).toBeNull()
  })
})
