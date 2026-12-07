import type { JournalQuestion } from '../../data/journalQuestions'
import type { JournalInputLine } from '../../lib/journal'

export const JOURNAL_ROWS = 4
export interface JournalDraft {
  debit: JournalInputLine[]
  credit: JournalInputLine[]
}
const yen = (n: number) => n.toLocaleString('ja-JP')

/** 仕訳の入力表（勘定科目プルダウン＋金額）。状態は親が持つ。 */
export function JournalInputTable({
  question,
  value,
  onChange,
  disabled = false,
}: {
  question: JournalQuestion
  value: JournalDraft
  onChange: (next: JournalDraft) => void
  disabled?: boolean
}) {
  const update = (side: 'debit' | 'credit', i: number, patch: Partial<JournalInputLine>) =>
    onChange({ ...value, [side]: value[side].map((r, j) => (j === i ? { ...r, ...patch } : r)) })

  const cell = (side: 'debit' | 'credit', i: number) => {
    const row = value[side][i]
    const label = side === 'debit' ? '借方' : '貸方'
    return (
      <>
        <td>
          <select
            aria-label={`${label}科目${i + 1}`}
            value={row.account}
            disabled={disabled}
            onChange={(e) => update(side, i, { account: e.target.value })}
          >
            <option value="">—</option>
            {question.accounts.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </td>
        <td>
          <input
            aria-label={`${label}金額${i + 1}`}
            inputMode="numeric"
            className="amount"
            value={row.amount}
            disabled={disabled}
            onChange={(e) => update(side, i, { amount: e.target.value })}
          />
        </td>
      </>
    )
  }

  return (
    <div className="table-wrap">
      <table className="journal-table">
        <colgroup>
          <col className="acc" />
          <col className="amt" />
          <col className="acc" />
          <col className="amt" />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={2}>借方</th>
            <th colSpan={2}>貸方</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: JOURNAL_ROWS }, (_, i) => (
            <tr key={i}>
              {cell('debit', i)}
              {cell('credit', i)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 正解の仕訳を表示する表 */
export function JournalAnswerTable({ question }: { question: JournalQuestion }) {
  const { debit, credit } = question.answer
  return (
    <table className="journal-table answer">
      <tbody>
        {Array.from({ length: Math.max(debit.length, credit.length) }, (_, i) => (
          <tr key={i}>
            <td>{debit[i]?.account}</td>
            <td className="num">{debit[i] && yen(debit[i].amount)}</td>
            <td>{credit[i]?.account}</td>
            <td className="num">{credit[i] && yen(credit[i].amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
