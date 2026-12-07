import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import type { Worksheet } from '../../lib/worksheet'

export type DrillRequest =
  | { mode: 'topic'; topicId: string; session?: string }
  | { mode: 'wrong'; session?: string }
  | { mode: 'random'; count: number; session?: string }
  | { mode: 'worksheet'; part: Worksheet['part']; id?: string }
  | { mode: 'mock' }

/**
 * 仕訳演習を始めるたびに別の ID を付ける。途中で教科書を開いて「戻る」で戻ったときやリロードしたときは、
 * 同じ ID から解いていた問題と進み具合を復元する（新しく始めたときは最初から）。
 */
export function withSession(req: DrillRequest): DrillRequest {
  if (req.mode !== 'topic' && req.mode !== 'wrong' && req.mode !== 'random') return req
  if (req.session) return req
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
  return { ...req, session: id }
}

interface SavedSession {
  questionIds: string[]
  results: boolean[]
}

const SESSION_PREFIX = 'boki3:drillSession:'

function loadSession(session: string | undefined): SavedSession | null {
  if (!session) return null
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + session)
    return raw ? (JSON.parse(raw) as SavedSession) : null
  } catch {
    return null
  }
}

export function saveSession(session: string | undefined, saved: SavedSession) {
  if (!session) return
  try {
    sessionStorage.setItem(SESSION_PREFIX + session, JSON.stringify(saved))
  } catch {
    // 保存できなければ復元をあきらめる
  }
}

export function restoreSession(session: string | undefined): { questions: JournalQuestion[]; results: boolean[] } | null {
  const saved = loadSession(session)
  if (!saved || !Array.isArray(saved.questionIds) || !Array.isArray(saved.results)) return null
  const questions = saved.questionIds.map((id) => journalQuestions.find((q) => q.id === id))
  // 問題が削除・変更されていたら復元しない
  if (questions.some((q) => !q) || saved.results.length > questions.length) return null
  return { questions: questions as JournalQuestion[], results: saved.results }
}

