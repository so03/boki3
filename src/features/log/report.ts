import { topics } from '../../data/topics'
import { addDays, diffDays, formatShort, isValidDate, today, type ISODate } from '../../lib/date'
import { PASS_LINE } from '../../lib/score'
import type { MockRecord } from '../mock/mockExam'
import { diaryText, type Diary } from './diary'
import { ACTIVITIES, activityLabels, dayTotal, formatDuration, loggedDates, type Activity, type DayTotal, type StudyLog, type TopicCount } from './studyLog'

export interface ReportInput {
  startDate: ISODate
  examDate: ISODate
  todayDate: ISODate
  log: StudyLog
  diary: Diary
  mocks: MockRecord[]
  /** 教科書の章（論点ID）→ 読了にした日 */
  lessonsRead: Record<string, string>
}

export interface ReportDay extends DayTotal {
  /** 学習開始日を1日目とした日数 */
  dayNumber: number
  journal: TopicCount
  /** 第2問・第3問を解いた回数 */
  worksheetAttempts: number
  /** その日の出来事（模試の点数・読了した章・苦手の克服など） */
  events: string[]
  diary: string
}

export interface TopicJourney {
  topicId: string
  name: string
  /** 初めて苦手（正答率70%未満）になった日 */
  weakOn: ISODate
  /** 苦手を克服した（直近の正答率が80%以上に戻った）日。いまも苦手なら undefined */
  resolvedOn?: ISODate
  /** 克服したときの直近の正答率（%） */
  resolvedRate?: number
}

export interface MockPoint {
  date: ISODate
  dayNumber: number
  total: number
  part1: number
  part2: number
  part3: number
  passed: boolean
}

export interface Report {
  startDate: ISODate
  examDate: ISODate
  /** 記録の最終日（今日か受験日の早い方） */
  endDate: ISODate
  days: ReportDay[]
  /** 学習時間の記録がある日数 */
  studyDays: number
  totalSeconds: number
  seconds: Record<Activity, number>
  journal: TopicCount
  worksheetAttempts: number
  mocks: MockPoint[]
  journeys: TopicJourney[]
}

/** 苦手とみなす正答率（分析タブの基準と同じ） */
export const WEAK_RATE = 0.7
/** 克服したとみなす直近の正答率 */
export const RESOLVED_RATE = 0.8
/** 正答率を判断するのに使う直近の解答回数 */
const WINDOW = 5

/** 計画の開始日より前の記録をさかのぼって含める最大の日数 */
const MAX_DAYS_BEFORE = 60

const topicName = (id: string) => topics.find((t) => t.id === id)?.name ?? id

/**
 * 論点ごとに、苦手になった日と克服した日を日ごとの解答記録から求める。
 * 直近（少なくとも5回分になるまでさかのぼった日々）の正答率が70%未満になったら苦手、
 * 苦手のあとで80%以上に戻ったら克服とする（境目で行ったり来たりしないよう、基準に幅を持たせる）。
 */
export function topicJourneys(days: { date: ISODate; topics: Record<string, TopicCount> }[]): TopicJourney[] {
  const ids = new Set(days.flatMap((d) => Object.keys(d.topics)))
  const out: TopicJourney[] = []
  for (const id of ids) {
    const history: TopicCount[] = []
    let weak = false
    let weakOn: ISODate | undefined
    let resolvedOn: ISODate | undefined
    let resolvedRate: number | undefined
    for (const d of days) {
      const c = d.topics[id]
      if (!c || c.attempts === 0) continue
      history.push(c)
      let attempts = 0
      let correct = 0
      for (let i = history.length - 1; i >= 0 && attempts < WINDOW; i--) {
        attempts += history[i].attempts
        correct += history[i].correct
      }
      if (attempts < WINDOW) continue
      const rate = correct / attempts
      if (!weak && rate < WEAK_RATE) {
        weak = true
        weakOn ??= d.date
        resolvedOn = undefined
        resolvedRate = undefined
      } else if (weak && rate >= RESOLVED_RATE) {
        weak = false
        resolvedOn = d.date
        resolvedRate = Math.floor(rate * 100)
      }
    }
    if (weakOn) out.push({ topicId: id, name: topicName(id), weakOn, resolvedOn, resolvedRate })
  }
  const order = (id: string) => topics.findIndex((t) => t.id === id)
  return out.sort((a, b) => (a.weakOn < b.weakOn ? -1 : a.weakOn > b.weakOn ? 1 : order(a.topicId) - order(b.topicId)))
}

function sumTopics(t: Record<string, TopicCount>): TopicCount {
  let attempts = 0
  let correct = 0
  for (const c of Object.values(t)) {
    attempts += c.attempts
    correct += c.correct
  }
  return { attempts, correct }
}

export function buildReport(input: ReportInput): Report {
  const { log, diary, mocks, lessonsRead, examDate } = input
  const safeMocks = Array.isArray(mocks) ? mocks.filter((m) => m && typeof m.at === 'string' && !Number.isNaN(Date.parse(m.at))) : []
  const readDates: Record<string, ISODate> = {}
  if (lessonsRead && typeof lessonsRead === 'object')
    for (const [id, at] of Object.entries(lessonsRead)) if (typeof at === 'string' && isValidDate(at.slice(0, 10))) readDates[id] = at.slice(0, 10)
  const diaryDates = diary && typeof diary === 'object' ? Object.keys(diary).filter((d) => isValidDate(d) && diaryText(diary, d)) : []
  const recorded = [...loggedDates(log), ...diaryDates, ...safeMocks.map((m) => today(new Date(m.at))), ...Object.values(readDates)].sort()
  // 開始日より前に記録があれば（計画を作り直したときなど）そこから。ただし時計の狂った端末の記録などで
  // 範囲が大きく広がらないよう、開始日の60日前・受験日（か今日の遅い方）の翌日までに限る
  const earliest = addDays(input.startDate, -MAX_DAYS_BEFORE)
  const latest = addDays(input.todayDate > examDate ? input.todayDate : examDate, 1)
  const inRange = recorded.filter((d) => d >= earliest && d <= latest)
  const startDate = [input.startDate, ...inRange].sort()[0]
  const endDate = input.todayDate < examDate ? input.todayDate : examDate
  const lastDate = [endDate, ...inRange].sort().at(-1)!

  const mockPoints: MockPoint[] = safeMocks.map((m) => {
    const date = today(new Date(m.at))
    return {
      date,
      dayNumber: diffDays(startDate, date) + 1,
      total: m.total,
      part1: m.part1,
      part2: m.part2,
      part3: m.part3,
      passed: m.passed,
    }
  })

  const visibleMocks = mockPoints.filter((m) => m.date >= startDate && m.date <= lastDate)
  const totals: DayTotal[] = []
  for (let d = startDate; d <= lastDate; d = addDays(d, 1)) totals.push(dayTotal(log, d))
  const journeys = topicJourneys(totals)

  const events = new Map<ISODate, string[]>()
  const addEvent = (date: ISODate, text: string) => events.set(date, [...(events.get(date) ?? []), text])
  for (const t of topics) {
    const at = readDates[t.id]
    if (at) addEvent(at, `教科書「${t.name}」を読了`)
  }
  visibleMocks.forEach((m, i) => addEvent(m.date, `模試${i + 1}回目 ${m.total}点（${m.passed ? '合格点' : `合格点まで${PASS_LINE - m.total}点`}）`))
  for (const j of journeys) {
    addEvent(j.weakOn, `「${j.name}」が苦手と判明`)
    if (j.resolvedOn) addEvent(j.resolvedOn, `「${j.name}」を克服（直近の正答率${j.resolvedRate}%）`)
  }

  const days: ReportDay[] = totals.map((t) => ({
    ...t,
    dayNumber: diffDays(startDate, t.date) + 1,
    journal: sumTopics(t.topics),
    worksheetAttempts: Object.values(t.worksheets).reduce((s, w) => s + w.attempts, 0),
    events: events.get(t.date) ?? [],
    diary: diaryText(diary, t.date),
  }))

  const seconds = Object.fromEntries(ACTIVITIES.map((a) => [a, days.reduce((s, d) => s + d.seconds[a], 0)])) as Record<Activity, number>
  return {
    startDate,
    examDate,
    endDate,
    days,
    studyDays: days.filter((d) => d.totalSeconds >= 60).length,
    totalSeconds: days.reduce((s, d) => s + d.totalSeconds, 0),
    seconds,
    journal: sumTopics(Object.fromEntries(days.map((d) => [d.date, d.journal]))),
    worksheetAttempts: days.reduce((s, d) => s + d.worksheetAttempts, 0),
    mocks: visibleMocks,
    journeys,
  }
}

const rate = (c: TopicCount) => (c.attempts ? `${Math.floor((c.correct / c.attempts) * 100)}%` : '—')

/** 表のセルに入れられるよう、改行と | を置き換える */
const cell = (s: string) => s.replace(/\r?\n/g, ' ').replace(/\|/g, '｜')

function breakdown(seconds: Record<Activity, number>): string {
  return ACTIVITIES.filter((a) => seconds[a] >= 60)
    .map((a) => `${activityLabels[a]} ${formatDuration(seconds[a])}`)
    .join('、')
}

/** 公開用の学習記録（Markdown） */
export function reportMarkdown(r: Report): string {
  const lines: string[] = []
  const span = diffDays(r.startDate, r.examDate)
  lines.push(`# 簿記3級 ${span > 0 ? `${span}日間の` : ''}学習記録`)
  lines.push('')
  lines.push(`- 学習期間: ${formatShort(r.startDate)} 〜 ${formatShort(r.endDate)}（受験日 ${formatShort(r.examDate)}）`)
  lines.push(`- 学習した日: ${r.studyDays}日 / 合計 ${formatDuration(r.totalSeconds)}`)
  const bd = breakdown(r.seconds)
  if (bd) lines.push(`- 内訳: ${bd}`)
  lines.push(`- 仕訳を解いた回数: ${r.journal.attempts}回（正答率 ${rate(r.journal)}）`)
  if (r.worksheetAttempts) lines.push(`- 第2問・第3問を解いた回数: ${r.worksheetAttempts}回`)
  if (r.mocks.length) {
    const best = Math.max(...r.mocks.map((m) => m.total))
    lines.push(`- 模擬試験: ${r.mocks.length}回（${r.mocks.map((m) => `${m.total}点`).join(' → ')}、最高 ${best}点）`)
  }
  lines.push('')

  if (r.mocks.length) {
    lines.push('## 模擬試験の推移')
    lines.push('')
    lines.push('| 回 | 日付 | 第1問 | 第2問 | 第3問 | 合計 |')
    lines.push('| --- | --- | ---: | ---: | ---: | ---: |')
    r.mocks.forEach((m, i) =>
      lines.push(`| ${i + 1}回目 | ${m.dayNumber}日目（${formatShort(m.date)}） | ${m.part1} | ${m.part2} | ${m.part3} | **${m.total}**${m.passed ? ' ✓' : ''} |`),
    )
    lines.push('')
    lines.push(`合格点は${PASS_LINE}点（100点満点）。`)
    lines.push('')
  }

  if (r.journeys.length) {
    lines.push('## 苦手だった論点と克服')
    lines.push('')
    lines.push('| 論点 | 苦手と判明 | 克服 |')
    lines.push('| --- | --- | --- |')
    for (const j of r.journeys) {
      const start = diffDays(r.startDate, j.weakOn) + 1
      const end = j.resolvedOn ? `${diffDays(r.startDate, j.resolvedOn) + 1}日目（${formatShort(j.resolvedOn)}）` : 'まだ'
      lines.push(`| ${cell(j.name)} | ${start}日目（${formatShort(j.weakOn)}） | ${end} |`)
    }
    lines.push('')
    lines.push(`直近の正答率が${WEAK_RATE * 100}%未満になったら苦手、その後${RESOLVED_RATE * 100}%以上に戻ったら克服としています。`)
    lines.push('')
  }

  lines.push('## 日ごとの記録')
  lines.push('')
  lines.push('| 日 | 日付 | 学習時間 | 内訳 | 仕訳（正答率） | 出来事 | ひとこと |')
  lines.push('| --- | --- | ---: | --- | --- | --- | --- |')
  for (const d of r.days) {
    const journal = d.journal.attempts ? `${d.journal.attempts}回（${rate(d.journal)}）` : ''
    lines.push(
      `| ${d.dayNumber}日目 | ${formatShort(d.date)} | ${d.totalSeconds >= 60 ? formatDuration(d.totalSeconds) : '休み'} | ${breakdown(d.seconds)} | ${journal} | ${cell(d.events.join('、'))} | ${cell(d.diary)} |`,
    )
  }
  lines.push('')
  lines.push('学習時間は、アプリを開いて操作していた時間を自動で記録したものです（しばらく操作がない間は数えていません）。')
  lines.push('')
  return lines.join('\n')
}
