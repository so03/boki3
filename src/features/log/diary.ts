import type { ISODate } from '../../lib/date'
import { shareAcrossTabs } from '../../lib/storage'

/** 1日1行の日記（その日の感想・つまずいたこと）。日付ごとに、最後に書き換えた方を同期で採用する */
export interface DiaryEntry {
  text: string
  /** 最後に書き換えた日時（ISO） */
  at: string
}
export type Diary = Record<ISODate, DiaryEntry>

export const DIARY_KEY = 'diary'
shareAcrossTabs(DIARY_KEY)
export const DIARY_MAX_LENGTH = 200

function isEntry(v: unknown): v is DiaryEntry {
  return typeof v === 'object' && v !== null && typeof (v as DiaryEntry).text === 'string' && typeof (v as DiaryEntry).at === 'string'
}

/**
 * 書き換えた日時。端末の時計がずれていても、その日の記録として知っている日時より後になるようにする
 * （時計の遅れた端末で書き直した内容が、同期で古い内容に戻らないように）。
 */
function nextAt(prev: DiaryEntry | undefined, now: Date): string {
  const t = now.getTime()
  const p = prev ? Date.parse(prev.at) : NaN
  return new Date(Number.isFinite(p) && p >= t ? p + 1 : t).toISOString()
}

/** 空にしたときも消さずに残す（同期で他の端末の古い内容が戻らないように） */
export function setDiary(diary: Diary, date: ISODate, text: string, now: Date = new Date()): Diary {
  if (!isObjectMap(diary)) diary = {}
  const prev = isEntry(diary[date]) ? diary[date] : undefined
  const value = text.slice(0, DIARY_MAX_LENGTH)
  if ((prev?.text ?? '') === value) return diary
  return { ...diary, [date]: { text: value, at: nextAt(prev, now) } }
}

function isObjectMap(v: unknown): v is Diary {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** 読み取り用。壊れた同期データでも落ちないようにする */
export function diaryText(diary: unknown, date: ISODate): string {
  if (!isObjectMap(diary)) return ''
  const e = diary[date]
  return isEntry(e) ? e.text : ''
}

export function mergeDiary(a: Diary, b: Diary): Diary {
  if (!isObjectMap(a)) a = {}
  if (!isObjectMap(b)) b = {}
  const out: Diary = {}
  for (const date of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = isEntry(a[date]) ? a[date] : undefined
    const y = isEntry(b[date]) ? b[date] : undefined
    // 同時刻なら文の大小で決め、どちらの端末で合わせても同じ結果にする
    const v = !x ? y : !y ? x : y.at !== x.at ? (y.at > x.at ? y : x) : y.text > x.text ? y : x
    if (v) out[date] = v
  }
  return out
}
