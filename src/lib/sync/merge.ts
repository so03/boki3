import type { QuestionRecord, Records } from '../../features/drill/records'
import type { WorksheetRecord, WorksheetRecords } from '../../features/worksheet/records'
import type { MockRecord } from '../../features/mock/mockExam'

/** 端末間で同期する保存キー */
export const SYNC_KEYS = ['settings', 'done', 'records', 'worksheetRecords', 'mockRecords', 'lessonsRead'] as const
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

/** 解答回数が多い方（同数なら最終解答が新しい方）を採用する */
function newer<T extends { attempts: number; lastAt: string }>(a: T | undefined, b: T | undefined): T | undefined {
  if (!a) return b
  if (!b) return a
  if (a.attempts !== b.attempts) return a.attempts > b.attempts ? a : b
  return a.lastAt >= b.lastAt ? a : b
}

function mergeById<T extends { attempts: number; lastAt: string }>(
  a: Record<string, T>,
  b: Record<string, T>,
  combine: (picked: T, other: T | undefined) => T = (p) => p,
): Record<string, T> {
  const out: Record<string, T> = {}
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const picked = newer(a[id], b[id])!
    out[id] = combine(picked, picked === a[id] ? b[id] : a[id])
  }
  return out
}

export function mergeRecords(a: Records, b: Records): Records {
  return mergeById<QuestionRecord>(a, b)
}

export function mergeWorksheetRecords(a: WorksheetRecords, b: WorksheetRecords): WorksheetRecords {
  return mergeById<WorksheetRecord>(a, b, (p, o) =>
    o && o.bestScore > p.bestScore ? { ...p, bestScore: o.bestScore } : p,
  )
}

/** 模試の履歴は受験日時で重複を除いて合わせ、古い順に並べる */
export function mergeMockRecords(a: MockRecord[], b: MockRecord[]): MockRecord[] {
  const byAt = new Map<string, MockRecord>()
  for (const r of [...a, ...b]) if (!byAt.has(r.at)) byAt.set(r.at, r)
  return [...byAt.values()].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0))
}

/** 教科書の読了記録を合わせる。同じ章は早い方の日付を採用する */
export function mergeLessonsRead(a: Record<string, string>, b: Record<string, string>): Record<string, string> {
  const out = { ...b }
  for (const [id, at] of Object.entries(a)) if (!out[id] || at < out[id]) out[id] = at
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
 * - 演習記録・模試履歴は両方の記録を残す（問題ごとに解答回数の多い方）
 * - 設定・計画のチェック状況は最後に変更した方を採用する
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
      // 教科書の読了は両方の端末の分を残す（同じ章は先に読んだ日）
      value = mergeLessonsRead(l as Record<string, string>, r as Record<string, string>)
    else if (key === 'done' && !samePlan(local.data.settings, remote.data.settings))
      // 試験日・開始日が違えば計画が別物なので、採用した設定と同じ側のチェック状況を使う
      value = settingsFromLocal ? l : r
    else value = (lAt ?? '') >= (rAt ?? '') ? l : r // 同時刻・どちらも不明ならこの端末を優先
    if (value === undefined) continue
    out.data[key] = value
    const at = laterOf(lAt, rAt)
    if (at) out.updatedAt[key] = at
  }
  return out
}
