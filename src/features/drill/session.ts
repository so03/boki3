import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import type { Worksheet } from '../../lib/worksheet'
import { JOURNAL_ROWS, type JournalDraft } from './JournalInput'

export type DrillRequest =
  | { mode: 'topic'; topicId: string; session?: string }
  | { mode: 'wrong'; session?: string }
  /** 指定した問題（模試の間違えた・空欄の問題） */
  | { mode: 'ids'; ids: string[]; session?: string }
  | { mode: 'random'; count: number; session?: string }
  | { mode: 'worksheet'; part: Worksheet['part']; id?: string }
  | { mode: 'mock'; session?: string }

/**
 * 仕訳演習・模試を始めるたびに別の ID を付ける。途中で教科書を開いて「戻る」で戻ったときやリロードしたときは、
 * 同じ ID から解いていた問題と進み具合（模試は採点結果）を復元する（新しく始めたときは最初から）。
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

export const SESSION_PREFIX = 'boki3:drillSession:'
const LIST_KEY = SESSION_PREFIX + '_list'
const MOCK_LIST_KEY = SESSION_PREFIX + '_mockList'
/** 保存しておく演習の数（タブを開いたまま何度も演習を始めても増え続けないように） */
const MAX_SESSIONS = 10

function loadSession(session: string | undefined): unknown {
  if (!session) return null
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + session)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveEntry(key: string, value: unknown, listKey = LIST_KEY) {
  try {
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify(value))
    const raw = sessionStorage.getItem(listKey)
    const list = (raw ? (JSON.parse(raw) as string[]) : []).filter((s) => s !== key)
    list.push(key)
    for (const old of list.splice(0, Math.max(0, list.length - MAX_SESSIONS))) sessionStorage.removeItem(SESSION_PREFIX + old)
    sessionStorage.setItem(listKey, JSON.stringify(list))
  } catch {
    // 保存できなければ復元をあきらめる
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
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(SESSION_PREFIX)) sessionStorage.removeItem(key)
  } catch {
    // 使えない環境では何もしない
  }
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
