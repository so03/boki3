import { beforeEach, describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { restoreSession, saveSession, withSession } from './session'

describe('演習の進み具合の保存', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    globalThis.sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage
  })

  it('仕訳演習を始めるたびに別のIDを付け、付いていれば変えない', () => {
    const a = withSession({ mode: 'random', count: 15 })
    const b = withSession({ mode: 'random', count: 15 })
    expect(a.mode === 'random' && a.session).toBeTruthy()
    expect(a).not.toEqual(b)
    expect(withSession(a)).toBe(a)
    expect(withSession({ mode: 'mock' })).toEqual({ mode: 'mock' })
  })

  it('保存した問題と結果を復元する', () => {
    const [q1, q2] = journalQuestions
    saveSession('s1', { questionIds: [q1.id, q2.id], results: [true] })
    expect(restoreSession('s1')).toEqual({ questions: [q1, q2], results: [true] })
    expect(restoreSession('none')).toBeNull()
    expect(restoreSession(undefined)).toBeNull()
  })

  it('問題がなくなっていたら復元しない', () => {
    saveSession('s2', { questionIds: ['deleted'], results: [] })
    expect(restoreSession('s2')).toBeNull()
  })
})
