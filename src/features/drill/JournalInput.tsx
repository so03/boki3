import type { JournalQuestion } from '../../data/journalQuestions'
import type { JournalInputLine } from '../../lib/journal'
import { AmountInput } from './AmountInput'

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

  const side = (key: 'debit' | 'credit') => {
    const label = key === 'debit' ? '借方' : '貸方'
    return (
      <table className="journal-table journal-side">
        <colgroup>
          <col className="acc" />
          <col className="amt" />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={2}>{label}</th>
          </tr>
        </thead>
        <tbody>
          {value[key].map((row, i) => (
            <tr key={i}>
              <td>
                <select
                  aria-label={`${label}科目${i + 1}`}
                  value={row.account}
                  disabled={disabled}
                  onChange={(e) => {
                    update(key, i, { account: e.target.value })
                    // スマホ：科目を選んだら、同じ行の金額が空ならそこへ移り、数字キーボードを出す。
                    // iOS はタップなどの操作の中で focus したときだけキーボードを出すので、この中ですぐ focus する
                    if (e.target.value && !row.amount && window.matchMedia('(pointer: coarse)').matches) {
                      e.currentTarget.closest('tr')?.querySelector<HTMLInputElement>('input[inputmode]')?.focus()
                    }
                  }}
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
                <AmountInput
                  label={`${label}金額${i + 1}`}
                  value={row.amount}
                  disabled={disabled}
                  onChange={(v) => update(key, i, { amount: v })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )
  }

  // 広い画面では借方・貸方を左右に、スマホでは上下に並べて金額欄を広く取る
  return (
    <div className="journal-input">
      {side('debit')}
      {side('credit')}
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
