import { beforeEach, describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { worksheets } from '../../data/worksheets'
import { collectBlanks } from '../../lib/worksheet'
import { emptyDraft } from './journalDraft'
import {
  discardPausedDrill,
  finishCurrentDrill,
  clearSessions,
  clearWorksheetDraft,
  loadMockResult,
  loadPausedDrill,
  loadWorksheetDraft,
  restoreSession,
  saveMockResult,
  saveSession,
  saveWorksheetDraft,
  setCurrentDrill,
  withSession,
  type DrillRequest,
} from './session'

describe('演習の進み具合の保存', () => {
  const makeStorage = () => {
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
    return storage as unknown as Storage
  }
  beforeEach(() => {
    globalThis.localStorage = makeStorage()
    globalThis.sessionStorage = makeStorage()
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
    localStorage.setItem('boki3:drillSession:s3', JSON.stringify({ questionIds: [q1.id], results: [1], index: 1 }))
    expect(restoreSession('s3')).toBeNull()
    // 表示中の問題の位置がおかしければ未解答の問題から、行数の違う入力内容は捨てる
    const bad = { debit: [], credit: [] }
    localStorage.setItem('boki3:drillSession:s4', JSON.stringify({ questionIds: [q1.id], results: [], index: -1, draft: bad }))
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

  it('途中でやめた仕訳演習を「続きから」に出し、最後まで解いたら・やめたら出さない', () => {
    const [q1, q2] = journalQuestions
    const session = 'p1'
    const req: DrillRequest = { mode: 'random', count: 2, session }
    expect(loadPausedDrill()).toBeNull()
    saveSession(session, { questionIds: [q1.id, q2.id], results: [true], index: 1 })
    setCurrentDrill(req)
    expect(loadPausedDrill()).toEqual({ request: req, position: 2, total: 2 })
    // 解説を表示したまま中断したときも、次に解く問題の番号を出す
    saveSession(session, { questionIds: [q1.id, q2.id], results: [true], index: 0 })
    expect(loadPausedDrill()).toMatchObject({ position: 2 })
    // 最後の問題の解説を表示したまま中断したら、もう解く問題はない
    saveSession(session, { questionIds: [q1.id, q2.id], results: [true, false], index: 1 })
    expect(loadPausedDrill()).toBeNull()
    // 別の演習が終わっても外さない
    saveSession(session, { questionIds: [q1.id, q2.id], results: [true], index: 1 })
    finishCurrentDrill('other')
    expect(loadPausedDrill()).not.toBeNull()
    // 最後まで解いたら外すが、結果画面を開き直せるよう進み具合は残す
    finishCurrentDrill(session)
    expect(loadPausedDrill()).toBeNull()
    expect(restoreSession(session)).not.toBeNull()
    // 「やめる」は進み具合も消す
    setCurrentDrill(req)
    discardPausedDrill()
    expect(loadPausedDrill()).toBeNull()
    expect(restoreSession(session)).toBeNull()
  })

  it('1問目を開いただけ・入力を消した・模試・第2問形式は「続きから」に出さない', () => {
    const [q1] = journalQuestions
    const req: DrillRequest = { mode: 'topic', topicId: q1.topicId, session: 'p2' }
    saveSession('p2', { questionIds: [q1.id], results: [], index: 0 })
    setCurrentDrill(req)
    expect(loadPausedDrill()).toBeNull()
    saveSession('p2', { questionIds: [q1.id], results: [], index: 0, draft: emptyDraft() })
    expect(loadPausedDrill()).toBeNull()
    setCurrentDrill(withSession({ mode: 'mock' }))
    setCurrentDrill({ mode: 'worksheet', part: '第2問' })
    const draft = emptyDraft()
    draft.debit[0] = { account: '現金', amount: '' }
    saveSession('p2', { questionIds: [q1.id], results: [], index: 0, draft })
    expect(loadPausedDrill()).toMatchObject({ request: req, position: 1, total: 1 })
  })

  it('中断中の演習は、ほかの演習をいくつ開いても押し出さない', () => {
    const [q1, q2] = journalQuestions
    saveSession('keep', { questionIds: [q1.id, q2.id], results: [true], index: 1 })
    setCurrentDrill({ mode: 'wrong', session: 'keep' })
    for (let i = 0; i < 12; i++) saveSession(`o${i}`, { questionIds: [q1.id], results: [], index: 0 })
    expect(loadPausedDrill()).toMatchObject({ position: 2 })
    expect(restoreSession('o1')).toBeNull()
    expect(restoreSession('o2')).toBeNull()
    expect(restoreSession('o3')).not.toBeNull()
  })

  it('以前の版で sessionStorage に保存した途中の演習を引き継ぐ', () => {
    const [q1] = journalQuestions
    sessionStorage.setItem('boki3:drillSession:old', JSON.stringify({ questionIds: [q1.id], results: [], index: 0 }))
    expect(restoreSession('old')).toEqual({ questions: [q1], results: [], index: 0, draft: undefined })
    expect(localStorage.getItem('boki3:drillSession:old')).not.toBeNull()
    expect(sessionStorage.getItem('boki3:drillSession:old')).toBeNull()
  })

  it('第2問・第3問形式の採点前の入力を保存し、空なら・採点したら消す', () => {
    const ws = worksheets[0]
    const [a, b] = collectBlanks(ws).map((x) => x.id)
    expect(loadWorksheetDraft(ws)).toBeNull()
    saveWorksheetDraft(ws.id, { [a]: '100', [b]: true, removed: '1' })
    // 今の問題にない解答欄は捨てる
    expect(loadWorksheetDraft(ws)).toEqual({ [a]: '100', [b]: true })
    saveWorksheetDraft(ws.id, { [a]: ' ', [b]: false })
    expect(loadWorksheetDraft(ws)).toBeNull()
    saveWorksheetDraft(ws.id, { removed: '1' })
    expect(loadWorksheetDraft(ws)).toBeNull()
    saveWorksheetDraft(ws.id, { [a]: '100' })
    clearWorksheetDraft(ws.id)
    expect(loadWorksheetDraft(ws)).toBeNull()
    saveWorksheetDraft(ws.id, { [a]: '1' })
    clearSessions()
    expect(loadWorksheetDraft(ws)).toBeNull()
  })
})

describe('第3問の整理仕訳のメモ', () => {
  it('メモだけでも保存・復元し、第3問以外では無視する', () => {
    const q3 = worksheets.find((w) => w.closing)!
    const q2 = worksheets.find((w) => !w.closing)!
    const memo = { 'memo:0:debit:0:account': '通信費' }
    saveWorksheetDraft(q3.id, memo)
    saveWorksheetDraft(q2.id, memo)
    expect(loadWorksheetDraft(q3)).toEqual(memo)
    expect(loadWorksheetDraft(q2)).toBeNull()
  })
})
