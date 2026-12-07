import type { JournalQuestion } from '../data/journalQuestions'
import { parseAmount, type JournalInputLine, type JournalLine } from './journal'
import { collectBlanks, isBlank, isBlankCorrect, type BlankCell, type Cell, type Worksheet, type WorksheetAnswers } from './worksheet'

/**
 * 問題と解答を、AI チャットなどに貼り付けて解説を頼めるプレーンテキストにする。
 * 画面の表は Markdown の表にし、解答欄は［1］［2］…の番号で示して、後ろに正解とあなたの解答を並べる。
 */

const yen = (n: number) => n.toLocaleString('ja-JP')

const INTRO = '日商簿記3級（2026年度の出題区分）の問題です。正解の理由と考え方を、初学者にも分かるように解説してください。'

function journalLines(lines: JournalLine[]): string {
  if (lines.length === 0) return '（なし）'
  return lines.map((l) => `${l.account} ${Number.isNaN(l.amount) ? '（金額未入力）' : yen(l.amount)}`).join('、')
}

function journalEntryText(debit: JournalLine[], credit: JournalLine[]): string[] {
  return [`（借方）${journalLines(debit)}`, `（貸方）${journalLines(credit)}`]
}

/** 科目か金額のどちらかを入力した行（科目を選び忘れた金額も、間違いの手がかりとして残す） */
function userLines(inputs: JournalInputLine[]): JournalLine[] {
  return inputs
    .filter((l) => l.account !== '' || l.amount.trim() !== '')
    .map((l) => ({ account: l.account || '（科目未選択）', amount: parseAmount(l.amount) }))
}

export interface JournalUserAnswer {
  debit: JournalInputLine[]
  credit: JournalInputLine[]
}

/** 第1問（仕訳）の問題・正解・解説（と自分の解答）をテキストにする */
export function journalCopyText(
  q: JournalQuestion,
  user?: { draft: JournalUserAnswer; correct: boolean },
): string {
  const out = [INTRO, '', '【問題】（仕訳）', q.text, '', `勘定科目の選択肢：${q.accounts.join('、')}`, '', '【正解】']
  out.push(...journalEntryText(q.answer.debit, q.answer.credit))
  if (user) {
    const debit = userLines(user.draft.debit)
    const credit = userLines(user.draft.credit)
    out.push('', `【私の解答】${user.correct ? '（正解）' : '（不正解）'}`)
    if (debit.length === 0 && credit.length === 0) out.push('（未記入）')
    else out.push(...journalEntryText(debit, credit))
  }
  out.push('', '【アプリの解説】', q.explanation)
  return out.join('\n')
}

function blankAnswerText(b: BlankCell): string {
  switch (b.kind) {
    case 'number':
      return b.answer === 0 ? '（空欄・記入なし）' : `${b.deduction ? '△' : ''}${yen(b.answer)}`
    case 'choice':
      return b.answer
    case 'check':
      return b.answer ? '✓（チェックする）' : '（チェックしない）'
  }
}

function userValueText(b: BlankCell, v: string | boolean | undefined): string {
  if (b.kind === 'check') return v === true ? '✓（チェックした）' : '（チェックしない）'
  if (typeof v !== 'string' || v.trim() === '') return '（未記入）'
  if (b.kind === 'number') {
    const m = v.trim().match(/^([△▲\-−－]?)(.*)$/)!
    const n = parseAmount(m[2])
    return Number.isNaN(n) ? v.trim() : `${m[1] ? '△' : ''}${yen(n)}`
  }
  return v
}

/** Markdown の表のセルに入れられるよう、区切り文字と改行を逃がす */
const cellText = (s: string) => s.replace(/\|/g, '｜').replace(/\n/g, ' ')

/** 第2問・第3問形式の問題・正解・解説（と自分の解答）をテキストにする */
export function worksheetCopyText(ws: Worksheet, answers?: WorksheetAnswers, score?: number): string {
  const blanks = collectBlanks(ws)
  const label = new Map(blanks.map((b, i) => [b.id, `［${i + 1}］`]))
  const inCloze = new Set(ws.blocks.flatMap((bl) => (bl.type === 'cloze' ? bl.parts.filter(isBlank).map((b) => b.id) : [])))
  const ref = (b: BlankCell) => label.get(b.id) ?? '［ ］'
  const cell = (c: Cell): string => {
    if (isBlank(c)) return ref(c)
    if (typeof c === 'number') return yen(c)
    return c ?? ''
  }

  const out = [INTRO, '', `【問題】${ws.part}：${ws.title}（${ws.maxScore}点）`]
  for (const block of ws.blocks) {
    out.push('')
    switch (block.type) {
      case 'text':
        out.push(block.text)
        break
      case 'list':
        out.push(...block.items.map((it) => `・${it}`))
        break
      case 'cloze':
        out.push(block.parts.map((p) => (isBlank(p) ? `${ref(p)}${p.kind === 'choice' ? `（選択肢：${p.options.join('／')}）` : ''}` : p)).join(''))
        break
      case 'table':
        if (block.caption) out.push(`〈${block.caption}〉`)
        out.push(`| ${block.header.map(cellText).join(' | ')} |`)
        out.push(`|${block.header.map(() => '---').join('|')}|`)
        for (const row of block.rows) out.push(`| ${row.map((c) => cellText(cell(c))).join(' | ')} |`)
        break
    }
  }

  out.push('', answers ? `【正解と私の解答】${score !== undefined ? `（${score} / ${ws.maxScore}点）` : ''}` : '【正解】')
  for (const b of blanks) {
    let line = `${ref(b)} 正解：${blankAnswerText(b)}`
    // 表の中の選択式の欄は、問題文に選択肢が出ないのでここで示す
    if (b.kind === 'choice' && !inCloze.has(b.id)) line += `（選択肢：${b.options.join('／')}）`
    if (answers) {
      const v = answers[b.id]
      line += ` ／ 私の解答：${userValueText(b, v)} ${isBlankCorrect(b, v) ? '○' : '×'}`
    }
    out.push(line)
  }
  out.push('', '【アプリの解説】', ...ws.explanation.map((e) => `・${e}`))
  return out.join('\n')
}
