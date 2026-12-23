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

/** 科目ごとの金額にまとめる（行の順序は問わない）。 */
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

/** 同じ側で2行以上に書いた科目（出てきた順・重複なし） */
function repeatedAccounts(lines: JournalLine[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const l of lines) {
    if (seen.has(l.account)) repeated.add(l.account)
    seen.add(l.account)
  }
  return [...repeated]
}

/**
 * 借方・貸方それぞれで、同じ勘定科目を2行以上に分けて書いた科目。
 * 本試験（CBT）では同じ科目は借方・貸方それぞれ1回しか使えず、分けて書くと合計が合っていても不正解になる。
 */
export function duplicateAccounts(entry: JournalEntry): { debit: string[]; credit: string[] } {
  return { debit: repeatedAccounts(entry.debit), credit: repeatedAccounts(entry.credit) }
}

/**
 * 重複行があるときに見せる不正解の理由（なければ null）。
 * expected を渡すと、1行にまとめれば正解だったかどうかで言い方を変える。
 */
export function duplicateAccountsNote(entry: JournalEntry, expected?: JournalEntry): string | null {
  const { debit, credit } = duplicateAccounts(entry)
  const parts = [...debit.map((a) => `借方の「${a}」`), ...credit.map((a) => `貸方の「${a}」`)]
  if (parts.length === 0) return null
  const rule = '本試験では、同じ勘定科目は借方・貸方それぞれで1回しか使えません。'
  if (expected && matchesWhenMerged(entry, expected)) {
    return `${parts.join('、')}を2行以上に分けて書いたため不正解です。1行にまとめれば正解でしたが、${rule}同じ科目は1行にまとめて書きましょう。`
  }
  return `${parts.join('、')}を2行以上に分けて書いています。${rule}同じ科目は1行にまとめて書きましょう。`
}

/** 同じ側の同じ科目を合算すれば正解と一致するか（重複行の有無は見ない） */
export function matchesWhenMerged(answer: JournalEntry, expected: JournalEntry): boolean {
  return sameSide(answer.debit, expected.debit) && sameSide(answer.credit, expected.credit)
}

/**
 * 解答の仕訳が正解と一致するか。
 * 借方・貸方それぞれで、科目ごとの金額が一致すれば正解（行の順序は問わない）。
 * 本試験と同じく、同じ側に同じ科目を2行以上書いた解答は不正解にする。
 */
export function isCorrectEntry(answer: JournalEntry, expected: JournalEntry): boolean {
  const dup = duplicateAccounts(answer)
  if (dup.debit.length > 0 || dup.credit.length > 0) return false
  return matchesWhenMerged(answer, expected)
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

/** 先頭の △ を付け外しする（控除額の欄の入力補助）。 */
export function toggleDeduction(value: string): string {
  const v = value.trim()
  return /^[△▲\-−－]/.test(v) ? v.slice(1) : '△' + v
}
