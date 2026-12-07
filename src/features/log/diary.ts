import type { ISODate } from '../../lib/date'

/** 1日1行の日記（その日の感想・つまずいたこと）。日付ごとに、最後に書き換えた方を同期で採用する */
export interface DiaryEntry {
  text: string
  /** 最後に書き換えた日時（ISO） */
  at: string
}
export type Diary = Record<ISODate, DiaryEntry>

export const DIARY_KEY = 'diary'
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
  const value = text.slice(0, DIARY_MAX_LENGTH)
  if ((diary[date]?.text ?? '') === value) return diary
  return { ...diary, [date]: { text: value, at: nextAt(diary[date], now) } }
}

export function mergeDiary(a: Diary, b: Diary): Diary {
  const out: Diary = {}
  for (const date of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = isEntry(a[date]) ? a[date] : undefined
    const y = isEntry(b[date]) ? b[date] : undefined
    const v = !x ? y : !y ? x : y.at > x.at ? y : x
    if (v) out[date] = v
  }
  return out
}
