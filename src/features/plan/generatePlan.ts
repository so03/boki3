import { topics as defaultTopics, type Topic } from '../../data/topics'
import { addDays, diffDays, type ISODate } from '../../lib/date'

export type TaskKind = 'learn' | 'review' | 'practice' | 'mock' | 'final'

export interface PlanTask {
  /** 計画内で一意。設定が同じなら再生成しても同じIDになる。 */
  id: string
  kind: TaskKind
  title: string
  detail: string
  minutes: number
  /** 論点別演習に紐づく場合の論点ID */
  topicId?: string
}

export type Phase = 'input' | 'practice' | 'final'

export interface PlanDay {
  date: ISODate
  /** 1始まりの日目 */
  dayNumber: number
  phase: Phase
  tasks: PlanTask[]
}

export interface PlanSettings {
  /** 学習開始日 */
  startDate: ISODate
  /** 受験日（この日は計画に含めない） */
  examDate: ISODate
  /** 1日の学習時間（分） */
  minutesPerDay: number
}

export const phaseLabels: Record<Phase, string> = {
  input: 'インプット＋仕訳',
  practice: '本試験形式の演習',
  final: '直前総まとめ',
}

/** インプット期に充てる割合（残りは本試験形式の演習・模試） */
const INPUT_RATIO = 0.6
/** 毎日の復習に充てる割合 */
const REVIEW_RATIO = 0.2
const MOCK_MINUTES = 60

function round5(min: number): number {
  return Math.max(5, Math.round(min / 5) * 5)
}

/**
 * 受験日から逆算して日ごとの学習計画を作る。
 * 前半: 論点を学習量の重みに応じて日割りし、毎日前日までの間違いを復習。
 * 後半: 第2問・第3問対策と60分の模擬試験を回す。
 * 前日: 総まとめ。
 */
export function generatePlan(settings: PlanSettings, topics: Topic[] = defaultTopics): PlanDay[] {
  const totalDays = diffDays(settings.startDate, settings.examDate)
  if (totalDays <= 0) return []
  const perDay = Math.max(15, settings.minutesPerDay)

  const hasFinal = totalDays >= 3
  const remaining = totalDays - (hasFinal ? 1 : 0)
  const inputDays = Math.max(1, Math.min(remaining, Math.round(remaining * INPUT_RATIO)))
  const practiceDays = remaining - inputDays

  const days: PlanDay[] = []
  const dayAt = (i: number, phase: Phase): PlanDay => ({
    date: addDays(settings.startDate, i),
    dayNumber: i + 1,
    phase,
    tasks: [],
  })

  // --- インプット期 ---
  const totalWeight = topics.reduce((s, t) => s + t.weight, 0)
  const spans: { topic: Topic; start: number; end: number }[] = []
  // 境界を半日単位にそろえ、1日に10分だけの論点のような細切れを作らない。
  const grain = Math.min(0.5, inputDays / topics.length)
  const snap = (x: number) => Math.round(x / grain) * grain
  let cum = 0
  let prevEnd = 0
  topics.forEach((topic, i) => {
    cum += topic.weight
    const left = topics.length - 1 - i
    const start = prevEnd
    const end =
      left === 0
        ? inputDays
        : Math.min(inputDays - left * grain, Math.max(start + grain, snap((cum / totalWeight) * inputDays)))
    spans.push({ topic, start, end })
    prevEnd = end
  })
  const EPS = 1e-9
  for (let d = 0; d < inputDays; d++) {
    const day = dayAt(d, 'input')
    const reviewMinutes = d > 0 ? round5(perDay * REVIEW_RATIO) : 0
    const learnMinutes = perDay - reviewMinutes
    const overlaps = spans
      .map((s) => ({ ...s, overlap: Math.min(s.end, d + 1) - Math.max(s.start, d) }))
      .filter((s) => s.overlap > EPS)
    const overlapSum = overlaps.reduce((s, o) => s + o.overlap, 0)
    for (const o of overlaps) {
      const firstDay = Math.floor(o.start + EPS)
      const lastDay = Math.ceil(o.end - EPS) - 1
      const parts = lastDay - firstDay + 1
      const suffix = parts > 1 ? `（${d - firstDay + 1}/${parts}）` : ''
      day.tasks.push({
        id: '',
        kind: 'learn',
        title: `${o.topic.name}${suffix}`,
        detail: `テキストで要点を学習し、仕訳演習を解く。要点: ${o.topic.summary}`,
        minutes: round5((learnMinutes * o.overlap) / overlapSum),
        topicId: o.topic.id,
      })
    }
    if (reviewMinutes > 0) {
      day.tasks.push({
        id: '',
        kind: 'review',
        title: '間違えた問題の復習',
        detail: '前日までに間違えた仕訳を解き直す。',
        minutes: reviewMinutes,
      })
    }
    days.push(day)
  }

  // --- 本試験形式の演習期 ---
  for (let p = 0; p < practiceDays; p++) {
    const day = dayAt(inputDays + p, 'practice')
    const isLast = p === practiceDays - 1
    const slot = isLast ? 2 : p % 3
    if (slot === 2) {
      day.tasks.push({
        id: '',
        kind: 'mock',
        title: '模擬試験（60分・本試験形式）',
        detail: '第1問〜第3問を時間を計って解き、70点以上を目指す。目安: 第1問20分 → 第3問25分 → 第2問15分。',
        minutes: MOCK_MINUTES,
      })
      day.tasks.push({
        id: '',
        kind: 'review',
        title: '模試の見直し・解き直し',
        detail: '間違えた問題の論点をテキストで確認し、解き直す。',
        minutes: round5(Math.max(15, perDay - MOCK_MINUTES)),
      })
    } else {
      const review = round5(perDay * REVIEW_RATIO)
      const rest = perDay - review
      if (slot === 0) {
        day.tasks.push(
          {
            id: '',
            kind: 'practice',
            title: '第2問対策：補助簿・勘定記入',
            detail: '補助簿の選択、勘定記入、伝票、語句選択の問題を解く。',
            minutes: round5(rest * 0.5),
            topicId: 'vouchers-books',
          },
          {
            id: '',
            kind: 'practice',
            title: '第3問対策：財務諸表',
            detail: '決算整理事項から損益計算書・貸借対照表を作成する。',
            minutes: round5(rest * 0.5),
            topicId: 'statements',
          },
        )
      } else {
        day.tasks.push(
          {
            id: '',
            kind: 'practice',
            title: '第1問対策：仕訳15問を20分で',
            detail: '全論点から弱点優先で15問。1問あたり1分強のペースを体に覚えさせる。',
            minutes: round5(rest * 0.4),
          },
          {
            id: '',
            kind: 'practice',
            title: '第3問対策：決算整理後残高試算表',
            detail: '決算整理仕訳を切ってから残高を集計する手順を固める。',
            minutes: round5(rest * 0.6),
            topicId: 'closing',
          },
        )
      }
      day.tasks.push({
        id: '',
        kind: 'review',
        title: '間違えた問題の復習',
        detail: '間違えた問題を解き直す。',
        minutes: review,
      })
    }
    days.push(day)
  }

  // --- 直前 ---
  if (hasFinal) {
    const day = dayAt(totalDays - 1, 'final')
    day.tasks.push(
      {
        id: '',
        kind: 'final',
        title: '総まとめ：間違えた問題を総復習',
        detail: 'これまでに間違えた問題だけを解き直す。新しい問題には手を出さない。',
        minutes: round5(Math.max(15, perDay - 15)),
      },
      {
        id: '',
        kind: 'final',
        title: '試験当日の確認',
        detail: '会場・時間、本人確認書類、電卓。時間配分（第1問→第3問→第2問）を確認し、早めに寝る。',
        minutes: 15,
      },
    )
    days.push(day)
  }

  for (const day of days) {
    day.tasks.forEach((t, i) => {
      t.id = `${day.date}#${i}`
    })
  }
  return days
}

/** 完了したタスク。値は完了した日（以前の版で保存された true も許容） */
export type DoneMap = Record<string, true | ISODate>

export interface ProgressSummary {
  totalTasks: number
  doneTasks: number
  /** 今日より前の日で未完了のタスク数 */
  overdueTasks: number
  /** 完了率（0〜100、切り捨て） */
  percent: number
}

export function summarizeProgress(
  plan: PlanDay[],
  done: DoneMap,
  todayDate: ISODate,
): ProgressSummary {
  let totalTasks = 0
  let doneTasks = 0
  let overdueTasks = 0
  for (const day of plan) {
    for (const task of day.tasks) {
      totalTasks++
      if (done[task.id]) doneTasks++
      else if (diffDays(day.date, todayDate) > 0) overdueTasks++
    }
  }
  return {
    totalTasks,
    doneTasks,
    overdueTasks,
    percent: totalTasks === 0 ? 0 : Math.floor((doneTasks / totalTasks) * 100),
  }
}
