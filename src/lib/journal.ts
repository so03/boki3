/** 仕訳の1行（勘定科目と金額） */
export interface JournalLine {
  account: string
  amount: number
}

export interface JournalEntry {
  debit: JournalLine[]
  credit: JournalLine[]
}

/** 入力欄の1行。未入力・入力途中を許す。 */
export interface JournalInputLine {
  account: string
  amount: string
}

/** '1,000' や全角数字も受け付けて金額に変換。数値でなければ NaN。 */
export function parseAmount(raw: string): number {
  const normalized = raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,，、\s円]/g, '')
  if (normalized === '') return Number.NaN
  return /^\d+$/.test(normalized) ? Number(normalized) : Number.NaN
}

/**
 * 入力欄の表示用に桁区切りで整形する（例: '50000' → '50,000'）。
 * 金額として読めない入力はそのまま返す。
 */
export function formatAmountInput(raw: string): string {
  const v = parseAmount(raw)
  return Number.isNaN(v) ? raw : v.toLocaleString('ja-JP')
}

/** 科目が選ばれている行だけを JournalLine にする。 */
export function toLines(inputs: JournalInputLine[]): JournalLine[] {
  return inputs
    .filter((l) => l.account !== '')
    .map((l) => ({ account: l.account, amount: parseAmount(l.amount) }))
}

/** 同じ側の同じ科目は合算する（行の分け方・順序は問わない）。 */
function sumByAccount(lines: JournalLine[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const l of lines) map.set(l.account, (map.get(l.account) ?? 0) + l.amount)
  return map
}

function sameSide(a: JournalLine[], b: JournalLine[]): boolean {
  const ma = sumByAccount(a)
  const mb = sumByAccount(b)
  if (ma.size !== mb.size) return false
  for (const [account, amount] of ma) {
    if (mb.get(account) !== amount) return false
  }
  return true
}

/**
 * 解答の仕訳が正解と一致するか。
 * 借方・貸方それぞれで、科目ごとの金額が一致すれば正解（行の順序は問わない）。
 */
export function isCorrectEntry(answer: JournalEntry, expected: JournalEntry): boolean {
  return sameSide(answer.debit, expected.debit) && sameSide(answer.credit, expected.credit)
}

export function sideTotal(lines: JournalLine[]): number {
  return lines.reduce((s, l) => s + (Number.isNaN(l.amount) ? 0 : l.amount), 0)
}
