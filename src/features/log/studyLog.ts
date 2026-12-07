import { isValidDate, today, type ISODate } from '../../lib/date'
import { deviceId, shareAcrossTabs, updateStored } from '../../lib/storage'

/**
 * 日ごとの学習の記録（体験談・レポート用）。後からさかのぼって作れないので、学習した時点で残していく。
 *
 * 同期で両方の端末の分を残せるよう、日付ごと・端末ごとに分けて持つ。各端末は自分の分だけを増やし、
 * 値は増える一方なので、同期のときは端末ごとに大きい方を採れば両方の端末の記録が失われない。
 */

/** 学習の種類 */
export const ACTIVITIES = ['lesson', 'journal', 'worksheet', 'mock'] as const
export type Activity = (typeof ACTIVITIES)[number]

export const activityLabels: Record<Activity, string> = {
  lesson: '教科書',
  journal: '仕訳演習',
  worksheet: '第2問・第3問',
  mock: '模擬試験',
}

export interface TopicCount {
  attempts: number
  correct: number
}

export interface WorksheetDay {
  attempts: number
  /** その日の最高点 */
  best: number
}

export interface DayLog {
  /** 学習の種類ごとの時間（秒） */
  seconds?: Partial<Record<Activity, number>>
  /** 論点ごとの仕訳の解答回数・正解数（模擬試験の第1問を含む） */
  topics?: Record<string, TopicCount>
  /** 第2問・第3問の問題ごとの解答回数・最高点（模擬試験を含む） */
  worksheets?: Record<string, WorksheetDay>
}

/** 日付 → 端末ID → その端末のその日の記録 */
export type StudyLog = Record<ISODate, Record<string, DayLog>>

export const STUDY_LOG_KEY = 'studyLog'
shareAcrossTabs(STUDY_LOG_KEY)

function updateDay(log: StudyLog, date: ISODate, device: string, fn: (d: DayLog) => DayLog): StudyLog {
  const day = log[date] ?? {}
  return { ...log, [date]: { ...day, [device]: fn(day[device] ?? {}) } }
}

export function addSeconds(log: StudyLog, date: ISODate, device: string, activity: Activity, seconds: number): StudyLog {
  if (seconds <= 0) return log
  return updateDay(log, date, device, (d) => ({
    ...d,
    seconds: { ...d.seconds, [activity]: (d.seconds?.[activity] ?? 0) + seconds },
  }))
}

export function addJournalAnswer(log: StudyLog, date: ISODate, device: string, topicId: string, correct: boolean): StudyLog {
  return updateDay(log, date, device, (d) => {
    const prev = d.topics?.[topicId] ?? { attempts: 0, correct: 0 }
    return {
      ...d,
      topics: { ...d.topics, [topicId]: { attempts: prev.attempts + 1, correct: prev.correct + (correct ? 1 : 0) } },
    }
  })
}

export function addWorksheetScore(log: StudyLog, date: ISODate, device: string, id: string, score: number): StudyLog {
  return updateDay(log, date, device, (d) => {
    const prev = d.worksheets?.[id]
    return {
      ...d,
      worksheets: { ...d.worksheets, [id]: { attempts: (prev?.attempts ?? 0) + 1, best: Math.max(prev?.best ?? 0, score) } },
    }
  })
}

/** この端末の記録に書き足す（日付は端末のローカル日付） */
function logToday(fn: (log: StudyLog, date: ISODate, device: string) => StudyLog, now: Date = new Date()): void {
  const date = today(now)
  const device = deviceId()
  updateStored<StudyLog>(STUDY_LOG_KEY, {}, (log) => fn(isObject(log) ? log : {}, date, device))
}

export function logSeconds(activity: Activity, seconds: number, now?: Date): void {
  if (seconds > 0) logToday((log, date, device) => addSeconds(log, date, device, activity, Math.round(seconds)), now)
}

/** 仕訳を解いた記録。answers は [論点ID, 正解か] の並び */
export function logJournalAnswers(answers: [topicId: string, correct: boolean][]): void {
  if (answers.length === 0) return
  logToday((log, date, device) => answers.reduce((acc, [t, c]) => addJournalAnswer(acc, date, device, t, c), log))
}

export function logWorksheetScores(scores: [id: string, score: number][]): void {
  if (scores.length === 0) return
  logToday((log, date, device) => scores.reduce((acc, [id, s]) => addWorksheetScore(acc, date, device, id, s), log))
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** 値が増える一方の項目を、項目ごとに大きい方で合わせる */
function maxEach<T>(a: Record<string, T> | undefined, b: Record<string, T> | undefined, pick: (x: T, y: T) => T) {
  const x = isObject(a) ? a : undefined
  const y = isObject(b) ? b : undefined
  if (!x || !y) return x ?? y
  const out: Record<string, T> = { ...x }
  for (const [k, v] of Object.entries(y)) {
    if (v === null || v === undefined) continue
    out[k] = out[k] === null || out[k] === undefined ? v : pick(out[k], v)
  }
  return out
}

function mergeDayLog(a: DayLog, b: DayLog): DayLog {
  // 新しい版のアプリが足した項目は消さずに残す
  const out: DayLog = { ...a, ...b }
  const seconds = maxEach(a.seconds as Record<string, number>, b.seconds as Record<string, number>, (x, y) =>
    Math.max(num(x), num(y)),
  )
  // 解答回数と正解数は一緒に増えるので、回数の多い方の組をそのまま採る
  const topics = maxEach(a.topics, b.topics, (x, y) =>
    num(x.attempts) !== num(y.attempts) ? (num(x.attempts) > num(y.attempts) ? x : y) : num(x.correct) >= num(y.correct) ? x : y,
  )
  const worksheets = maxEach(a.worksheets, b.worksheets, (x, y) => ({
    attempts: Math.max(num(x.attempts), num(y.attempts)),
    best: Math.max(num(x.best), num(y.best)),
  }))
  if (seconds) out.seconds = seconds
  else delete out.seconds
  if (topics) out.topics = topics
  else delete out.topics
  if (worksheets) out.worksheets = worksheets
  else delete out.worksheets
  return out
}

/** 2つの端末の学習記録を合わせる。日付・端末ごとに、項目ごとに大きい方を採る */
export function mergeStudyLog(a: StudyLog, b: StudyLog): StudyLog {
  if (!isObject(b)) return isObject(a) ? a : {}
  if (!isObject(a)) return b
  const out: StudyLog = { ...a }
  for (const [date, bDay] of Object.entries(b)) {
    if (!isObject(bDay)) continue
    const aDay = isObject(out[date]) ? out[date] : {}
    const day: Record<string, DayLog> = { ...aDay }
    for (const [device, y] of Object.entries(bDay)) {
      if (!isObject(y)) continue
      day[device] = isObject(day[device]) ? mergeDayLog(day[device], y) : y
    }
    out[date] = day
  }
  return out
}

/** 1日分（全端末の合計） */
export interface DayTotal {
  date: ISODate
  seconds: Record<Activity, number>
  totalSeconds: number
  topics: Record<string, TopicCount>
  worksheets: Record<string, WorksheetDay>
}

export function dayTotal(log: StudyLog, date: ISODate): DayTotal {
  const seconds = Object.fromEntries(ACTIVITIES.map((a) => [a, 0])) as Record<Activity, number>
  const topics: Record<string, TopicCount> = {}
  const worksheets: Record<string, WorksheetDay> = {}
  const day: Record<string, DayLog> = isObject(log) && isObject(log[date]) ? log[date] : {}
  for (const d of Object.values(day)) {
    if (typeof d !== 'object' || d === null) continue
    for (const a of ACTIVITIES) seconds[a] += num(isObject(d.seconds) ? d.seconds[a] : 0)
    for (const [t, c] of Object.entries(isObject(d.topics) ? d.topics : {})) {
      if (!isObject(c)) continue
      const prev = topics[t] ?? { attempts: 0, correct: 0 }
      topics[t] = { attempts: prev.attempts + num(c.attempts), correct: prev.correct + num(c.correct) }
    }
    for (const [id, w] of Object.entries(isObject(d.worksheets) ? d.worksheets : {})) {
      if (!isObject(w)) continue
      const prev = worksheets[id]
      worksheets[id] = { attempts: (prev?.attempts ?? 0) + num(w.attempts), best: Math.max(prev?.best ?? 0, num(w.best)) }
    }
  }
  const totalSeconds = ACTIVITIES.reduce((s, a) => s + seconds[a], 0)
  return { date, seconds, totalSeconds, topics, worksheets }
}

/** 記録のある日（古い順） */
export function loggedDates(log: StudyLog): ISODate[] {
  if (!isObject(log)) return []
  return Object.keys(log)
    .filter(isValidDate)
    .sort()
}

/** 例: 1時間5分、45分、0分 */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const h = Math.floor(m / 60)
  if (h === 0) return `${m}分`
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`
}
