import { parseAmount } from './journal'

/** 解答欄（表のセルや文中の空欄） */
export type BlankCell =
  | {
      id: string
      kind: 'number'
      answer: number
      group?: string
      /** 控除額の欄。先頭の「△」「-」を付けて書いても正解にする（それ以外の欄では付けると不正解） */
      deduction?: boolean
    }
  | { id: string; kind: 'choice'; answer: string; options: string[]; group?: string }
  | { id: string; kind: 'check'; answer: boolean; group?: string }

export type Cell = string | number | null | BlankCell

export type Block =
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; caption?: string; header: string[]; rows: Cell[][] }
  | { type: 'cloze'; parts: (string | BlankCell)[] }

/** 第2問・第3問形式の問題（資料と解答欄からなる） */
export interface Worksheet {
  id: string
  part: '第2問' | '第3問'
  topicId: string
  title: string
  maxScore: number
  blocks: Block[]
  explanation: string[]
}

export type WorksheetAnswers = Record<string, string | boolean>

/** 1か所でも記入（チェック）したか */
export function isWorksheetTouched(answers: WorksheetAnswers | undefined): boolean {
  return Object.values(answers ?? {}).some((v) => (typeof v === 'string' ? v.trim() !== '' : v))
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
