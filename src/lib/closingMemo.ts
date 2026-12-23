/**
 * 第3問の整理仕訳のメモ（スマホ用の画面の下書き）。
 * 採点はしない。メモした仕訳を決算整理前の残高に足し引きし、解答欄を埋めるときの残高として見せる。
 */
import { accountCategory } from '../data/accounts'
import { parseAmount, toLines, type JournalInputLine } from './journal'
import { MEMO_PREFIX, type ClosingInfo, type WorksheetAnswers } from './worksheet'

/** メモの行数（借方・貸方それぞれ） */
export const MEMO_ROWS = 3

export interface Memo {
  debit: JournalInputLine[]
  credit: JournalInputLine[]
}

const SIDES = ['debit', 'credit'] as const
const FIELDS = ['account', 'amount'] as const
const memoKey = (index: number, side: string, row: number, field: string) => `${MEMO_PREFIX}${index}:${side}:${row}:${field}`

/** index 番目の決算整理事項のメモ */
export function readMemo(answers: WorksheetAnswers, index: number): Memo {
  const read = (side: string) =>
    Array.from({ length: MEMO_ROWS }, (_, row) => {
      const text = (field: string) => {
        const v = answers[memoKey(index, side, row, field)]
        return typeof v === 'string' ? v : ''
      }
      return { account: text('account'), amount: text('amount') }
    })
  return { debit: read('debit'), credit: read('credit') }
}

/** メモの変更を、解答の状態に書き込む [キー, 値] にする（変わった欄だけ） */
export function memoChanges(index: number, prev: Memo, next: Memo): [string, string][] {
  return SIDES.flatMap((side) =>
    next[side].flatMap((line, row) =>
      FIELDS.filter((f) => line[f] !== prev[side][row][f]).map((f): [string, string] => [memoKey(index, side, row, f), line[f]]),
    ),
  )
}

export function isMemoTouched(memo: Memo): boolean {
  return [...memo.debit, ...memo.credit].some((l) => l.account !== '' || l.amount.trim() !== '')
}

export interface LedgerAccount {
  account: string
  /** 残高（借方残高は正、貸方残高は負） */
  before: number
  after: number
  /** メモの借方・貸方の合計（精算表の修正記入欄） */
  debit: number
  credit: number
}

export interface Ledger {
  /** 決算整理前の残高がある科目 → メモで加わった科目の順 */
  accounts: Map<string, LedgerAccount>
  /** メモを反映した収益・費用の合計 */
  revenue: number
  expense: number
}

export function buildLedger(closing: ClosingInfo, answers: WorksheetAnswers): Ledger {
  const accounts = new Map<string, LedgerAccount>()
  for (const [account, d, c] of closing.preTB) {
    const before = (d ?? 0) - (c ?? 0)
    accounts.set(account, { account, before, after: before, debit: 0, credit: 0 })
  }
  closing.adjustments.forEach((_, i) => {
    const memo = readMemo(answers, i)
    for (const side of SIDES) {
      for (const { account, amount } of toLines(memo[side])) {
        // 金額が未入力・読めない行は反映しない
        if (Number.isNaN(amount)) continue
        const a = accounts.get(account) ?? { account, before: 0, after: 0, debit: 0, credit: 0 }
        a[side] += amount
        a.after += side === 'debit' ? amount : -amount
        accounts.set(account, a)
      }
    }
  })
  let revenue = 0
  let expense = 0
  for (const a of accounts.values()) {
    const category = accountCategory(a.account)?.category
    if (category === 'revenue') revenue -= a.after
    if (category === 'expense') expense += a.after
  }
  return { accounts, revenue, expense }
}

/** 列の合計。未入力の欄があれば missing に数える */
export function sumCells(values: (number | string | undefined)[]): { total: number; missing: number } {
  let total = 0
  let missing = 0
  for (const v of values) {
    const n = typeof v === 'number' ? v : parseAmount(v ?? '')
    if (Number.isNaN(n)) missing++
    else total += n
  }
  return { total, missing }
}
