import type { JournalQuestion } from '../../data/journalQuestions'

export interface QuestionRecord {
  attempts: number
  correct: number
  /** 直近の解答が正解だったか */
  lastCorrect: boolean
  lastAt: string
}

export type Records = Record<string, QuestionRecord>

export function recordAnswer(records: Records, questionId: string, correct: boolean, at: string): Records {
  const prev = records[questionId]
  return {
    ...records,
    [questionId]: {
      attempts: (prev?.attempts ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
      lastCorrect: correct,
      lastAt: at,
    },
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
