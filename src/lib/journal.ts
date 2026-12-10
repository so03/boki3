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
  // 先頭の △・マイナス（控除額の欄）は残したまま整形する
  const m = raw.trim().match(/^([△▲\-−－]?)(.*)$/)!
  // △だけ（数字なし）は空欄にする
  if (m[1] && m[2].trim() === '') return ''
  const v = parseAmount(m[2])
  if (Number.isNaN(v)) return raw
  // 数値に変換せず数字列のまま区切るので、桁数が多くても数字が変わらない
  const digits = m[2].replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  return m[1] + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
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

const yen = (n: number) => n.toLocaleString('ja-JP')

/**
 * 「解答する」の前に直してもらう入力ミスを返す（なければ null）。
 * 演習では貸借平均の原理を前提にし、借方合計と貸方合計が一致しない解答は採点しない。
 * 何も入力していないときは null（分からないときに答えを見られるようにする）。
 */
export function entryInputError(debit: JournalInputLine[], credit: JournalInputLine[]): string | null {
  const rows = [...debit, ...credit]
  if (rows.some((l) => l.account === '' && l.amount.trim() !== '')) return '勘定科目を選んでいない行があります。'
  if (rows.some((l) => l.account !== '' && l.amount.trim() === '')) return '金額を入力していない行があります。'
  if (rows.some((l) => l.account !== '' && Number.isNaN(parseAmount(l.amount)))) return '金額は数字で入力してください。'
  const d = sideTotal(toLines(debit))
  const c = sideTotal(toLines(credit))
  if (d !== c) return `借方合計（${yen(d)}円）と貸方合計（${yen(c)}円）が一致していません。`
  return null
}

/**
 * 入力欄の選択範囲（カーソル位置）に文字列を差し込む。「000」ボタンなどで使う。
 * 戻り値の caret は差し込んだ直後のカーソル位置。
 */
export function insertAtSelection(
  value: string,
  insert: string,
  start: number | null,
  end: number | null,
): { value: string; caret: number } {
  const s = Math.min(start ?? value.length, value.length)
  const e = Math.max(s, Math.min(end ?? s, value.length))
  return { value: value.slice(0, s) + insert + value.slice(e), caret: s + insert.length }
}

/**
 * 金額を「億・万」の読みで表す（例: 1250000 → '125万円'、12500 → '1万2,500円'）。
 * 入力中に0の数を確かめるために使う。金額として読めない入力は null。
 */
export function readAmountJa(raw: string): string | null {
  const m = raw.trim().match(/^([△▲\-−－]?)(.*)$/)!
  if (Number.isNaN(parseAmount(m[2]))) return null
  const digits = formatAmountInput(m[2]).replace(/,/g, '')
  const sign = m[1] ? '△' : ''
  // 桁数が多くても数字が変わらないよう、数字列のまま4桁ずつ区切る
  const units = ['', '万', '億', '兆', '京']
  const groups: string[] = []
  for (let i = digits.length; i > 0; i -= 4) groups.unshift(digits.slice(Math.max(0, i - 4), i))
  if (groups.length > units.length) return null
  const parts = groups
    .map((g, i) => ({ n: Number(g), unit: units[groups.length - 1 - i] }))
    .filter((p) => p.n > 0)
    .map((p) => p.n.toLocaleString('ja-JP') + p.unit)
  // △0 のような符号つきの0は、ただの0と読む
  return parts.length ? sign + parts.join('') + '円' : '0円'
}

/** 選択範囲を消す。選択がなければカーソルの前の1文字を消す（テンキーの ⌫）。 */
export function deleteBackward(
  value: string,
  start: number | null,
  end: number | null,
): { value: string; caret: number } {
  const s = Math.min(start ?? value.length, value.length)
  const e = Math.max(s, Math.min(end ?? s, value.length))
  if (s !== e) return { value: value.slice(0, s) + value.slice(e), caret: s }
  if (s === 0) return { value, caret: 0 }
  return { value: value.slice(0, s - 1) + value.slice(s), caret: s - 1 }
}

/** 先頭の △ を付け外しする（控除額の欄のテンキー）。 */
export function toggleDeduction(value: string): string {
  const v = value.trim()
  return /^[△▲\-−－]/.test(v) ? v.slice(1) : '△' + v
}
