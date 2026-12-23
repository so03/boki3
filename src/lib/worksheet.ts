import { parseAmount, type JournalEntry } from './journal'

/** 解答欄（表のセルや文中の空欄） */
export type BlankCell =
  | {
      id: string
      kind: 'number'
      answer: number
      group?: string
      /** 控除額の欄。先頭の「△」「-」を付けて書いても正解にする（それ以外の欄では付けると不正解） */
      deduction?: boolean
      /** 決算整理後残高がそのまま答えになる勘定科目（スマホの入力補助で使う） */
      source?: string
      /** 計算で求める欄（スマホの入力補助で使う） */
      calc?: 'total' | 'netIncome'
    }
  | { id: string; kind: 'choice'; answer: string; options: string[]; group?: string }
  | { id: string; kind: 'check'; answer: boolean; group?: string }

export type Cell = string | number | null | BlankCell

export type Block =
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; caption?: string; header: string[]; rows: Cell[][] }
  | { type: 'cloze'; parts: (string | BlankCell)[] }

/** 第3問の資料。スマホ用の画面（ClosingMobile）で、整理仕訳のメモと残高の計算に使う */
export interface ClosingInfo {
  /** 後T/B・精算表・財務諸表 */
  form: 'adjustedTB' | 'worksheet8' | 'statements'
  /** 会計期間（月割り計算に使う） */
  period: string
  /** 決算整理前残高 [勘定科目, 借方残高, 貸方残高] */
  preTB: [string, number | null, number | null][]
  adjustments: { text: string; entry: JournalEntry; note: string }[]
  /** 整理仕訳のメモで選べる勘定科目 */
  accounts: string[]
}

/** 第2問・第3問形式の問題（資料と解答欄からなる） */
export interface Worksheet {
  id: string
  part: '第2問' | '第3問'
  topicId: string
  title: string
  maxScore: number
  blocks: Block[]
  explanation: string[]
  closing?: ClosingInfo
}

export type WorksheetAnswers = Record<string, string | boolean>

/** 整理仕訳のメモ（採点しない下書き）を解答と一緒に持つときのキーの接頭辞 */
export const MEMO_PREFIX = 'memo:'

/** 解答欄に1か所でも記入（チェック）したか。整理仕訳のメモだけなら false */
export function isWorksheetTouched(answers: WorksheetAnswers | undefined): boolean {
  return Object.entries(answers ?? {}).some(([id, v]) => !id.startsWith(MEMO_PREFIX) && isFilled(v))
}

function isFilled(v: string | boolean | undefined): boolean {
  return typeof v === 'string' ? v.trim() !== '' : v === true
}

/** 解答欄かメモのどちらかに記入があるか（入力途中として保存するかどうか） */
export function hasWorksheetInput(answers: WorksheetAnswers): boolean {
  return Object.values(answers).some(isFilled)
}

/** まだ何も記入していない採点単位（精算表は1行、それ以外は1欄）の数 */
export function countUnfilled(ws: Worksheet, answers: WorksheetAnswers): number {
  const units = new Map<string, boolean>()
  for (const b of collectBlanks(ws)) {
    const key = b.group ?? b.id
    units.set(key, (units.get(key) ?? false) || isFilled(answers[b.id]))
  }
  return [...units.values()].filter((filled) => !filled).length
}

export function isBlank(cell: unknown): cell is BlankCell {
  return typeof cell === 'object' && cell !== null && 'kind' in cell && 'id' in cell
}

export function collectBlanks(ws: Worksheet): BlankCell[] {
  const out: BlankCell[] = []
  for (const b of ws.blocks) {
    if (b.type === 'table') for (const row of b.rows) for (const c of row) if (isBlank(c)) out.push(c)
    if (b.type === 'cloze') for (const p of b.parts) if (isBlank(p)) out.push(p)
  }
  return out
}

export function isBlankCorrect(blank: BlankCell, value: string | boolean | undefined): boolean {
  switch (blank.kind) {
    case 'number':
      // 金額がない欄（答えが0）は空欄のままで正解
      if (blank.answer === 0 && (value === undefined || (typeof value === 'string' && value.trim() === ''))) return true
      if (typeof value !== 'string') return false
      // 控除額の欄に限り「△8,000」「-8000」と書いても正解にする
      return parseAmount(blank.deduction ? value.trim().replace(/^[△▲\-−－]/, '') : value) === blank.answer
    case 'choice':
      return value === blank.answer
    case 'check':
      return (value === true) === blank.answer
  }
}

export interface WorksheetResult {
  blankResults: Record<string, boolean>
  correctUnits: number
  totalUnits: number
  score: number
}

/**
 * 採点。group を持つ空欄はグループ内がすべて正しいときだけ1単位の正解（補助簿選択の1取引など）。
 * 点数は 満点 × 正解単位数 ÷ 全単位数 の切り捨て。
 */
export function gradeWorksheet(ws: Worksheet, answers: WorksheetAnswers): WorksheetResult {
  const blankResults: Record<string, boolean> = {}
  const units = new Map<string, boolean>()
  for (const b of collectBlanks(ws)) {
    const ok = isBlankCorrect(b, answers[b.id])
    blankResults[b.id] = ok
    const key = b.group ?? b.id
    units.set(key, (units.get(key) ?? true) && ok)
  }
  const correctUnits = [...units.values()].filter(Boolean).length
  const totalUnits = units.size
  return {
    blankResults,
    correctUnits,
    totalUnits,
    score: totalUnits === 0 ? 0 : Math.floor((ws.maxScore * correctUnits) / totalUnits),
  }
}
