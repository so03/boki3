import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import { collectBlanks, hasWorksheetInput, MEMO_PREFIX, type Worksheet, type WorksheetAnswers } from '../../lib/worksheet'
import { JOURNAL_ROWS, type JournalDraft } from './JournalInput'
import { isDraftTouched } from './journalDraft'

export type DrillRequest = (
  | { mode: 'topic'; topicId: string; session?: string }
  | { mode: 'wrong'; session?: string }
  /** 指定した問題（模試の間違えた・空欄の問題） */
  | { mode: 'ids'; ids: string[]; session?: string }
  | { mode: 'random'; count: number; session?: string }
  | { mode: 'worksheet'; part: Worksheet['part']; id?: string }
  | { mode: 'mock'; session?: string }
) & {
  /**
   * 学習計画のタスクの「演習する」から始めたときのタスク。最後まで解いたらそのタスクを完了にする。
   * タスクIDは日付と並び順なので、計画を作り直したあとに別のタスクを完了にしないよう題名も持つ。
   */
  task?: { id: string; title: string }
}

/**
 * 仕訳演習・模試を始めるたびに別の ID を付ける。途中で教科書を開いて「戻る」で戻ったとき、リロードしたとき、
 * 「中断」して演習メニューの「続きから」で戻ったときは、同じ ID から解いていた問題と進み具合（模試は採点結果）を復元する。
 */
export function withSession(req: DrillRequest): DrillRequest {
  if (req.mode === 'worksheet') return req
  if (req.session) return req
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
  return { ...req, session: id }
}

export interface SavedSession {
  questionIds: string[]
  results: boolean[]
  /** 表示中の問題（解答済みなら results.length - 1、未解答なら results.length） */
  index: number
  /** 表示中の問題の入力内容 */
  draft?: JournalDraft
}

/**
 * 途中の演習はこの端末の localStorage に保存する（アプリを閉じても・スマホでタブが破棄されても続きから解けるように）。
 * 端末ごとの一時的な状態なので同期はしない（学習記録のキー boki3:v1: とは別の接頭辞）。
 */
export const SESSION_PREFIX = 'boki3:drillSession:'
const LIST_KEY = SESSION_PREFIX + '_list'
const MOCK_LIST_KEY = SESSION_PREFIX + '_mockList'
const WS_LIST_KEY = SESSION_PREFIX + '_wsList'
/** 中断中の仕訳演習（演習メニューの「続きから」に出す） */
const CURRENT_KEY = SESSION_PREFIX + '_current'
/** 保存しておく演習の数（何度も演習を始めても増え続けないように） */
const MAX_SESSIONS = 10

function readJson(key: string): unknown {
  try {
    let raw = localStorage.getItem(key)
    if (raw === null) {
      // 以前の版は sessionStorage に保存していた。開いていたタブの途中の演習を引き継ぐ
      raw = sessionStorage.getItem(key)
      if (raw !== null) {
        localStorage.setItem(key, raw)
        sessionStorage.removeItem(key)
      }
    }
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function removeKey(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // 使えない環境では何もしない
  }
}

function loadSession(session: string | undefined): unknown {
  return session ? readJson(SESSION_PREFIX + session) : null
}

function saveEntry(key: string, value: unknown, listKey = LIST_KEY) {
  try {
    localStorage.setItem(SESSION_PREFIX + key, JSON.stringify(value))
    const raw = readJson(listKey)
    const list = (Array.isArray(raw) ? (raw as unknown[]).filter((s): s is string => typeof s === 'string') : []).filter((s) => s !== key)
    list.push(key)
    // 中断中の演習は、ほかの演習をいくつ開いても押し出さない
    const current = readJson(CURRENT_KEY)
    const keep = isJournalRequest(current) ? current.session : null
    const evictable = list.filter((s) => s !== keep)
    for (const old of evictable.slice(0, Math.max(0, list.length - MAX_SESSIONS))) {
      localStorage.removeItem(SESSION_PREFIX + old)
      list.splice(list.indexOf(old), 1)
    }
    localStorage.setItem(listKey, JSON.stringify(list))
  } catch {
    // 保存できなければ復元をあきらめる
  }
}

function removeEntry(key: string, listKey: string) {
  removeKey(SESSION_PREFIX + key)
  const raw = readJson(listKey)
  if (!Array.isArray(raw)) return
  try {
    localStorage.setItem(listKey, JSON.stringify(raw.filter((s) => s !== key)))
  } catch {
    // 使えない環境では何もしない
  }
}

export function saveSession(session: string | undefined, saved: SavedSession) {
  if (session) saveEntry(session, saved)
}

/** 採点済みの模試（結果画面を「戻る」で開き直せるように） */
export interface SavedMock<Draft, Answers, Record> {
  part1Ids: string[]
  part2Ids: string[]
  part3Id: string
  drafts: Draft[]
  wsAnswers: Answers
  record: Record
}

const mockKey = (session: string) => `mock:${session}`

export function saveMockResult<D, A, R>(session: string | undefined, saved: SavedMock<D, A, R>) {
  // 解き直しの演習を何度しても模試の結果が押し出されないよう、演習とは別に数える
  if (session) saveEntry(mockKey(session), saved, MOCK_LIST_KEY)
}

export function loadMockResult(session: string | undefined): Partial<SavedMock<unknown, unknown, unknown>> | null {
  const v = loadSession(session && mockKey(session))
  return typeof v === 'object' && v !== null ? (v as Partial<SavedMock<unknown, unknown, unknown>>) : null
}

/** 保存した演習の進み具合をすべて消す（学習データの削除と一緒に） */
export function clearSessions() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(SESSION_PREFIX)) localStorage.removeItem(key)
    // 以前の版は sessionStorage に保存していた
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(SESSION_PREFIX)) sessionStorage.removeItem(key)
  } catch {
    // 使えない環境では何もしない
  }
}

type JournalRequest = Extract<DrillRequest, { mode: 'topic' | 'wrong' | 'ids' | 'random' }>

function isJournalRequest(v: unknown): v is JournalRequest & { session: string } {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  if (typeof r.session !== 'string') return false
  switch (r.mode) {
    case 'topic':
      return typeof r.topicId === 'string'
    case 'wrong':
      return true
    case 'ids':
      return Array.isArray(r.ids) && r.ids.every((id) => typeof id === 'string')
    case 'random':
      return typeof r.count === 'number'
    default:
      return false
  }
}

/** 解いている仕訳演習を「中断中」として覚える（新しく始めたら入れ替わる） */
export function setCurrentDrill(req: DrillRequest) {
  if (!isJournalRequest(req)) return
  try {
    localStorage.setItem(CURRENT_KEY, JSON.stringify(req))
  } catch {
    // 保存できなければ「続きから」を出さない
  }
}

/** 最後まで解いたら「中断中」から外す（結果画面をリロード・「戻る」で開き直せるよう、進み具合は残す） */
export function finishCurrentDrill(session: string | undefined) {
  const current = readJson(CURRENT_KEY)
  if (!isJournalRequest(current) || current.session === session) removeKey(CURRENT_KEY)
}

/** 中断中の演習をやめる（「やめる」を押した）。進み具合も消す */
export function discardPausedDrill() {
  const current = readJson(CURRENT_KEY)
  removeKey(CURRENT_KEY)
  if (isJournalRequest(current)) removeEntry(current.session, LIST_KEY)
}

export interface PausedDrill {
  request: DrillRequest
  /** 次に解く問題の番号（1から） */
  position: number
  total: number
}

/** 途中でやめた仕訳演習（なければ null）。最後まで解いたもの・復元できないものは出さない */
export function loadPausedDrill(): PausedDrill | null {
  const req = readJson(CURRENT_KEY)
  if (!isJournalRequest(req)) return null
  const restored = restoreSession(req.session)
  // 全問解答済み（最後の問題の解説を表示中を含む）なら出さない
  if (!restored || restored.results.length >= restored.questions.length) return null
  // 1問目を表示しただけで何も入力していなければ、中断中とはみなさない
  if (restored.results.length === 0 && !(restored.draft && isDraftTouched(restored.draft))) return null
  return { request: req, position: restored.results.length + 1, total: restored.questions.length }
}

const wsKey = (id: string) => `ws:${id}`

/** 第2問・第3問形式の採点前の入力内容（中断・リロードしても残す） */
export function saveWorksheetDraft(id: string, answers: WorksheetAnswers) {
  if (hasWorksheetInput(answers)) saveEntry(wsKey(id), answers, WS_LIST_KEY)
  else removeEntry(wsKey(id), WS_LIST_KEY)
}

/** 保存した入力内容（今の問題にある解答欄と、第3問の整理仕訳のメモだけ。何も入っていなければ null） */
export function loadWorksheetDraft(ws: Worksheet): WorksheetAnswers | null {
  const v = readJson(SESSION_PREFIX + wsKey(ws.id))
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const ids = new Set(collectBlanks(ws).map((b) => b.id))
  const answers: WorksheetAnswers = Object.fromEntries(
    Object.entries(v).filter(([id, x]) => (ids.has(id) || (ws.closing && id.startsWith(MEMO_PREFIX))) && (typeof x === 'string' || typeof x === 'boolean')),
  )
  return hasWorksheetInput(answers) ? answers : null
}

export function clearWorksheetDraft(id: string) {
  removeEntry(wsKey(id), WS_LIST_KEY)
}

function isDraft(v: unknown): v is JournalDraft {
  const isLines = (x: unknown) =>
    Array.isArray(x) &&
    x.length === JOURNAL_ROWS &&
    x.every((l) => typeof l === 'object' && l !== null && typeof l.account === 'string' && typeof l.amount === 'string')
  return typeof v === 'object' && v !== null && isLines((v as JournalDraft).debit) && isLines((v as JournalDraft).credit)
}

export interface RestoredSession {
  questions: JournalQuestion[]
  results: boolean[]
  index: number
  draft?: JournalDraft
}

export function restoreSession(session: string | undefined): RestoredSession | null {
  const saved = loadSession(session) as Partial<SavedSession> | null
  if (!saved || typeof saved !== 'object') return null
  const { questionIds, results, index, draft } = saved
  if (!Array.isArray(questionIds) || !questionIds.every((id) => typeof id === 'string')) return null
  if (!Array.isArray(results) || !results.every((r) => typeof r === 'boolean')) return null
  const questions = questionIds.map((id) => journalQuestions.find((q) => q.id === id))
  // 問題が削除・変更されていたら復元しない
  if (questions.some((q) => !q) || results.length > questions.length) return null
  const i = typeof index === 'number' && index >= 0 && (index === results.length - 1 || index === results.length) ? index : results.length
  return {
    questions: questions as JournalQuestion[],
    results,
    index: i,
    draft: isDraft(draft) && i < questions.length ? draft : undefined,
  }
}
