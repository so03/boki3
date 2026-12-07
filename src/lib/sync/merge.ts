import type { QuestionRecord, Records } from '../../features/drill/records'
import type { WorksheetRecord, WorksheetRecords } from '../../features/worksheet/records'
import type { MockRecord } from '../../features/mock/mockExam'
import type { DoneMap } from '../../features/plan/generatePlan'
import { mergeRecordCounts, totalCounts } from '../deviceCounts'
import { mergeStudyLog, type StudyLog } from '../../features/log/studyLog'
import { mergeDiary, type Diary } from '../../features/log/diary'

/** 端末間で同期する保存キー */
export const SYNC_KEYS = [
  'settings',
  'done',
  'doneChangedAt',
  'records',
  'worksheetRecords',
  'mockRecords',
  'lessonsRead',
  'lessonsReadChangedAt',
  'studyLog',
  'diary',
] as const
export type SyncKey = (typeof SYNC_KEYS)[number]

export interface Snapshot {
  version: 1
  data: Partial<Record<SyncKey, unknown>>
  /** キーごとの最終変更日時（ISO）。ない場合は最も古い扱い */
  updatedAt: Partial<Record<SyncKey, string>>
}

export function emptySnapshot(): Snapshot {
  return { version: 1, data: {}, updatedAt: {} }
}

export function parseSnapshot(text: string): Snapshot {
  const v = JSON.parse(text) as Partial<Snapshot>
  if (!v || v.version !== 1 || typeof v.data !== 'object' || v.data === null) throw new Error('同期データの形式が不正です')
  return { version: 1, data: v.data, updatedAt: v.updatedAt ?? {} }
}

/** キーの順序に左右されない JSON 文字列（変更があったかの比較用） */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`
  if (isObject(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
      .join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** 最後に解いた方（同時刻なら a） */
function latest<T extends { lastAt: string }>(a: T, b: T): T {
  return b.lastAt > a.lastAt ? b : a
}

function mergeById<T>(a: Record<string, T>, b: Record<string, T>, combine: (x: T, y: T) => T): Record<string, T> {
  const out: Record<string, T> = { ...a }
  for (const [id, y] of Object.entries(b)) {
    const x = out[id]
    // 同じ記録同士は形を変えない（以前の版の記録を同期のたびに書き換えないように）
    out[id] = x === undefined ? y : stableStringify(x) === stableStringify(y) ? x : combine(x, y)
  }
  return out
}

/**
 * 仕訳の演習記録を合わせる。解答回数・正解数は端末ごとに多い方を採って合計し（両方の端末で解いた分を残す）、
 * 直近の正誤は最後に解いた方を採用する。
 */
export function mergeRecords(a: Records, b: Records): Records {
  return mergeById<QuestionRecord>(a, b, (x, y) => {
    const byDevice = mergeRecordCounts(x, y)
    const last = latest(x, y)
    return { ...totalCounts(byDevice), lastCorrect: last.lastCorrect, lastAt: last.lastAt, byDevice }
  })
}

/** 第2問・第3問形式の記録を合わせる。解答回数は端末ごとに合計し、前回の点数は最後に解いた方、最高点は高い方を採用する */
export function mergeWorksheetRecords(a: WorksheetRecords, b: WorksheetRecords): WorksheetRecords {
  return mergeById<WorksheetRecord>(a, b, (x, y) => {
    const byDevice = mergeRecordCounts(x, y)
    const last = latest(x, y)
    return {
      attempts: totalCounts(byDevice).attempts,
      lastScore: last.lastScore,
      bestScore: Math.max(x.bestScore, y.bestScore),
      lastAt: last.lastAt,
      byDevice,
    }
  })
}

/** 模試の履歴は受験日時で重複を除いて合わせ、古い順に並べる */
export function mergeMockRecords(a: MockRecord[], b: MockRecord[]): MockRecord[] {
  const byAt = new Map<string, MockRecord>()
  for (const r of [...a, ...b]) if (!byAt.has(r.at)) byAt.set(r.at, r)
  return [...byAt.values()].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0))
}

/**
 * 教科書の読了記録を章ごとに合わせる。
 * - 読了の付け外しした日時が分かる章は、最後に付け外しした方を採用する（外したチェックも伝わる）
 * - どちらにも日時がない（この版より前に読了にした）章は、以前と同じくどちらかで読了なら読了とする
 * - 日時が同じなのに状態が違うときは、古い版のアプリが日時を残さずに付け外ししたので、
 *   読了記録全体を後から変更した方（aWins）を採用する（古い版と混在している間は、外したチェックが戻ることがある）
 * - どちらも読了なら早い方の日付を残す
 */
export function mergeLessonsRead(
  a: Record<string, string>,
  b: Record<string, string>,
  aAt: Record<string, string> = {},
  bAt: Record<string, string> = {},
  aWins = true,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const id of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(aAt), ...Object.keys(bAt)])) {
    const x = aAt[id]
    const y = bAt[id]
    let v: string | undefined
    if (a[id] && b[id]) v = a[id] < b[id] ? a[id] : b[id]
    else if (!x && !y) v = a[id] ?? b[id]
    else if (x === y) v = aWins ? a[id] : b[id]
    else v = (x ?? '') > (y ?? '') ? a[id] : b[id]
    if (v) out[id] = v
  }
  return out
}

/** タスクごとの、チェックを最後に付け外しした日時（ISO） */
export type DoneChangedAt = Record<string, string>

/**
 * 計画のチェック状況をタスクごとに合わせる。
 * - 付け外しした日時が分かるタスクは、最後に付け外しした方を採用する（外したチェックも正しく伝わる）
 * - 日時が同じ（どちらにもない場合を含む）なのに状態が違うときは、古い版のアプリが日時を残さずに付け外ししたので、
 *   以前と同じくチェック状況全体を後から変更した方（aWins）を採用する
 */
export function mergeDone(a: DoneMap, aAt: DoneChangedAt, b: DoneMap, bAt: DoneChangedAt, aWins = true): DoneMap {
  const out: DoneMap = {}
  for (const id of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(aAt), ...Object.keys(bAt)])) {
    const x = aAt[id]
    const y = bAt[id]
    let v: DoneMap[string] | undefined
    if (x === y) v = !a[id] === !b[id] ? a[id] : aWins ? a[id] : b[id]
    else v = (x ?? '') > (y ?? '') ? a[id] : b[id]
    if (v) out[id] = v
  }
  return out
}

/**
 * チェックを付け外しした日時。端末の時計がずれていても、この端末が知っている最新の操作より後になるようにする
 * （同期で受け取った他端末の操作を、時計の遅れた端末での操作が上書きできるように）。
 */
export function nextChangedAt(changed: DoneChangedAt, now: Date = new Date()): string {
  let latest = now.getTime()
  for (const at of Object.values(changed)) {
    const t = Date.parse(at)
    if (t >= latest) latest = t + 1
  }
  return new Date(latest).toISOString()
}

/** タスクごとに新しい方の日時を残す */
export function mergeDoneChangedAt(a: DoneChangedAt, b: DoneChangedAt): DoneChangedAt {
  const out = { ...a }
  for (const [id, at] of Object.entries(b)) if (!out[id] || at > out[id]) out[id] = at
  return out
}

/** 同じ計画（開始日・受験日が同じ）か。設定が片方にしかなければ同じとみなす */
function samePlan(a: unknown, b: unknown): boolean {
  if (!isObject(a) || !isObject(b)) return true
  return a.startDate === b.startDate && a.examDate === b.examDate
}

function laterOf(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b
  if (!b) return a
  return a >= b ? a : b
}

/**
 * 2つの端末のデータを合わせる。
 * - 演習記録・模試履歴は両方の記録を残す（解答回数は両端末の分を足し合わせる）
 * - 日ごとの学習記録は端末ごとに大きい方を採って両端末の分を残し、日記は日付ごとに後から書いた方を採用する
 * - 計画のチェック状況・教科書の読了は、タスク・章ごとに最後に付け外しした方を採用する
 * - 設定は最後に変更した方を採用する
 */
export function mergeSnapshots(local: Snapshot, remote: Snapshot): Snapshot {
  const out = emptySnapshot()
  // 新しい版のアプリが追加したキーは消さずに残す
  const known = new Set<string>(SYNC_KEYS)
  for (const [key, v] of Object.entries(remote.data) as [SyncKey, unknown][]) {
    if (known.has(key)) continue
    out.data[key] = v
    if (remote.updatedAt[key]) out.updatedAt[key] = remote.updatedAt[key]
  }
  const settingsFromLocal = (local.updatedAt.settings ?? '') >= (remote.updatedAt.settings ?? '')
  const plansMatch = samePlan(local.data.settings, remote.data.settings)
  const changedAt = (s: Snapshot, key: SyncKey): DoneChangedAt => (isObject(s.data[key]) ? (s.data[key] as DoneChangedAt) : {})
  const doneAt = (s: Snapshot) => changedAt(s, 'doneChangedAt')
  for (const key of SYNC_KEYS) {
    const l = local.data[key]
    const r = remote.data[key]
    const lAt = local.updatedAt[key]
    const rAt = remote.updatedAt[key]
    let value: unknown
    if (l === undefined) value = r
    else if (r === undefined) value = l
    else if (key === 'records' && isObject(l) && isObject(r)) value = mergeRecords(l as Records, r as Records)
    else if (key === 'worksheetRecords' && isObject(l) && isObject(r))
      value = mergeWorksheetRecords(l as WorksheetRecords, r as WorksheetRecords)
    else if (key === 'mockRecords' && Array.isArray(l) && Array.isArray(r))
      value = mergeMockRecords(l as MockRecord[], r as MockRecord[])
    else if (key === 'lessonsRead' && isObject(l) && isObject(r))
      value = mergeLessonsRead(
        l as Record<string, string>,
        r as Record<string, string>,
        changedAt(local, 'lessonsReadChangedAt'),
        changedAt(remote, 'lessonsReadChangedAt'),
        (lAt ?? '') >= (rAt ?? ''),
      )
    else if (key === 'studyLog' && isObject(l) && isObject(r)) value = mergeStudyLog(l as StudyLog, r as StudyLog)
    else if (key === 'diary' && isObject(l) && isObject(r)) value = mergeDiary(l as Diary, r as Diary)
    else if (key === 'lessonsReadChangedAt' && isObject(l) && isObject(r))
      value = mergeDoneChangedAt(l as DoneChangedAt, r as DoneChangedAt)
    else if ((key === 'done' || key === 'doneChangedAt') && !plansMatch)
      // 試験日・開始日が違えば計画が別物（タスクIDが日付から作られる）なので、採用した設定と同じ側のチェック状況を使う
      value = settingsFromLocal ? l : r
    else if (key === 'done' && isObject(l) && isObject(r))
      value = mergeDone(l as DoneMap, doneAt(local), r as DoneMap, doneAt(remote), (lAt ?? '') >= (rAt ?? ''))
    else if (key === 'doneChangedAt' && isObject(l) && isObject(r))
      value = mergeDoneChangedAt(l as DoneChangedAt, r as DoneChangedAt)
    else value = (lAt ?? '') >= (rAt ?? '') ? l : r // 同時刻・どちらも不明ならこの端末を優先
    if (value === undefined) continue
    out.data[key] = value
    const at = laterOf(lAt, rAt)
    if (at) out.updatedAt[key] = at
  }
  return out
}
