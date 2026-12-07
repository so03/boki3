import type { JournalQuestion } from '../../data/journalQuestions'
import { addCount, countsOf, totalCounts, type DeviceCounts } from '../../lib/deviceCounts'
import { deviceId } from '../../lib/storage'

export interface QuestionRecord {
  attempts: number
  correct: number
  /** 直近の解答が正解だったか */
  lastCorrect: boolean
  lastAt: string
  /** 端末ごとの解答回数（同期で両端末の回数を足し合わせるため）。attempts・correct はこの合計 */
  byDevice?: DeviceCounts
}

export type Records = Record<string, QuestionRecord>

export function recordAnswer(
  records: Records,
  questionId: string,
  correct: boolean,
  at: string,
  device: string = deviceId(),
): Records {
  const byDevice = addCount(countsOf(records[questionId]), device, correct)
  return {
    ...records,
    [questionId]: { ...totalCounts(byDevice), lastCorrect: correct, lastAt: at, byDevice },
  }
}

/** 直近で間違えたままの問題（復習対象） */
export function wrongQuestions(questions: JournalQuestion[], records: Records): JournalQuestion[] {
  return questions.filter((q) => records[q.id] && !records[q.id].lastCorrect)
}

export interface TopicStats {
  total: number
  /** 一度でも解いた問題数 */
  tried: number
  /** 直近で正解している問題数 */
  mastered: number
}

export function topicStats(questions: JournalQuestion[], records: Records): TopicStats {
  let tried = 0
  let mastered = 0
  for (const q of questions) {
    const r = records[q.id]
    if (!r) continue
    tried++
    if (r.lastCorrect) mastered++
  }
  return { total: questions.length, tried, mastered }
}

/** 出題の優先度。直近で間違えた問題 > 未着手 > 正答率の低い問題 > 安定して正解している問題 */
export function priority(record: QuestionRecord | undefined): number {
  if (!record) return 3
  if (!record.lastCorrect) return 5
  const rate = record.correct / record.attempts
  return rate < 1 ? 2 : 1
}

/**
 * 弱点を優先してランダムに count 問選ぶ（重み付き・重複なし）。
 * rand は [0,1) を返す関数（テストで固定するため注入可能）。
 */
export function pickWeighted(
  questions: JournalQuestion[],
  records: Records,
  count: number,
  rand: () => number = Math.random,
): JournalQuestion[] {
  const pool = questions.map((q) => ({ q, w: priority(records[q.id]) }))
  const picked: JournalQuestion[] = []
  while (picked.length < count && pool.length > 0) {
    const total = pool.reduce((s, p) => s + p.w, 0)
    let r = rand() * total
    let i = 0
    while (i < pool.length - 1 && r >= pool[i].w) {
      r -= pool[i].w
      i++
    }
    picked.push(pool[i].q)
    pool.splice(i, 1)
  }
  return picked
}
