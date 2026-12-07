/** 日付は 'YYYY-MM-DD' 形式の文字列（ローカル日付）で扱う。 */
export type ISODate = string

const DAY_MS = 24 * 60 * 60 * 1000

function toUTC(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUTC(ms: number): ISODate {
  const dt = new Date(ms)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 端末のローカル日付で今日を返す。 */
export function today(now: Date = new Date()): ISODate {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTC(toUTC(date) + days * DAY_MS)
}

/** to − from の日数。 */
export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS)
}

export function isValidDate(date: string): date is ISODate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  return fromUTC(toUTC(date)) === date
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

/** 例: 12/7(月) */
export function formatShort(date: ISODate): string {
  const dt = new Date(toUTC(date))
  return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}(${WEEKDAYS[dt.getUTCDay()]})`
}
