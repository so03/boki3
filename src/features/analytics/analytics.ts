import type { JournalQuestion } from '../../data/journalQuestions'
import type { Topic } from '../../data/topics'
import { addDays, diffDays, type ISODate } from '../../lib/date'
import type { Records } from '../drill/records'
import type { DoneMap, PlanDay } from '../plan/generatePlan'

export interface TopicAccuracy {
  topic: Topic
  /** 問題数 */
  total: number
  /** 解いた問題数 */
  tried: number
  attempts: number
  correct: number
  /** 解答の正答率（0〜100）。未着手なら null */
  rate: number | null
}

/** 論点別の正答率。正答率の低い順（未着手は最後）。 */
export function topicAccuracy(topics: Topic[], questions: JournalQuestion[], records: Records): TopicAccuracy[] {
  const rows = topics
    .map((topic) => {
      const qs = questions.filter((q) => q.topicId === topic.id)
      let tried = 0
      let attempts = 0
      let correct = 0
      for (const q of qs) {
        const r = records[q.id]
        if (!r) continue
        tried++
        attempts += r.attempts
        correct += r.correct
      }
      return {
        topic,
        total: qs.length,
        tried,
        attempts,
        correct,
        rate: attempts === 0 ? null : Math.floor((correct / attempts) * 100),
      }
    })
    .filter((r) => r.total > 0)
  return rows.sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101))
}

/** 弱点の論点: 正答率が基準未満のものを弱い順に */
export function weakTopics(rows: TopicAccuracy[], threshold = 70, limit = 3): TopicAccuracy[] {
  return rows.filter((r) => r.rate !== null && r.rate < threshold).slice(0, limit)
}

/** 直近 days 日の、完了したタスクの予定時間（分）。完了日が記録されているものだけ数える。 */
export function studyMinutesByDay(
  plan: PlanDay[],
  done: DoneMap,
  todayDate: ISODate,
  days = 14,
): { date: ISODate; minutes: number }[] {
  const minutes = new Map<ISODate, number>()
  for (const day of plan) {
    for (const t of day.tasks) {
      const d = done[t.id]
      if (typeof d === 'string') minutes.set(d, (minutes.get(d) ?? 0) + t.minutes)
    }
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(todayDate, i - days + 1)
    return { date, minutes: minutes.get(date) ?? 0 }
  })
}

export interface CatchUp {
  /** 今日より前で未完了のタスクの合計時間（分） */
  overdueMinutes: number
  /** 今日を含む、受験日前日までの残り日数 */
  remainingDays: number
  /** 遅れを残りの日で取り戻すのに1日あたり上乗せする時間（5分単位で切り上げ） */
  extraPerDay: number
}

export function catchUp(plan: PlanDay[], done: DoneMap, todayDate: ISODate, examDate: ISODate): CatchUp {
  let overdueMinutes = 0
  for (const day of plan) {
    if (diffDays(day.date, todayDate) <= 0) continue
    for (const t of day.tasks) if (!done[t.id]) overdueMinutes += t.minutes
  }
  const remainingDays = Math.max(0, diffDays(todayDate, examDate))
  const extraPerDay = remainingDays === 0 ? 0 : Math.ceil(overdueMinutes / remainingDays / 5) * 5
  return { overdueMinutes, remainingDays, extraPerDay }
}
