import { describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { topics } from '../../data/topics'
import { recordAnswer } from '../drill/records'
import { generatePlan } from '../plan/generatePlan'
import { catchUp, studyMinutesByDay, topicAccuracy, weakTopics } from './analytics'

describe('topicAccuracy', () => {
  it('正答率の低い順で、未着手は最後', () => {
    const cash = journalQuestions.filter((q) => q.topicId === 'cash')
    const merch = journalQuestions.filter((q) => q.topicId === 'merchandise')
    let r = recordAnswer({}, cash[0].id, false, 't')
    r = recordAnswer(r, cash[1].id, true, 't')
    r = recordAnswer(r, merch[0].id, true, 't')
    const rows = topicAccuracy(topics, journalQuestions, r)
    expect(rows[0].topic.id).toBe('cash')
    expect(rows[0].rate).toBe(50)
    expect(rows[1].topic.id).toBe('merchandise')
    expect(rows.at(-1)!.rate).toBeNull()
    expect(rows.some((x) => x.topic.id === 'trial-balance')).toBe(false)
    expect(weakTopics(rows).map((x) => x.topic.id)).toEqual(['cash'])
  })
})

describe('学習時間と遅れ', () => {
  const plan = generatePlan({ startDate: '2026-12-07', examDate: '2027-01-06', minutesPerDay: 120 })
  it('完了日ごとに予定時間を合計（日付のない古い記録は数えない）', () => {
    const done = { [plan[0].tasks[0].id]: '2026-12-07', [plan[1].tasks[0].id]: true as const }
    const days = studyMinutesByDay(plan, done, '2026-12-08', 3)
    expect(days).toEqual([
      { date: '2026-12-06', minutes: 0 },
      { date: '2026-12-07', minutes: plan[0].tasks[0].minutes },
      { date: '2026-12-08', minutes: 0 },
    ])
  })
  it('遅れた分を残り日数で割って1日の上乗せ時間を出す', () => {
    const c = catchUp(plan, {}, '2026-12-09', '2027-01-06')
    const overdue = [...plan[0].tasks, ...plan[1].tasks].reduce((s, t) => s + t.minutes, 0)
    expect(c.overdueMinutes).toBe(overdue)
    expect(c.remainingDays).toBe(28)
    expect(c.extraPerDay).toBe(Math.ceil(overdue / 28 / 5) * 5)
    expect(catchUp(plan, {}, '2026-12-07', '2027-01-06').extraPerDay).toBe(0)
  })
})
