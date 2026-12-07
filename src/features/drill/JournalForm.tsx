import { useState } from 'react'
import type { JournalQuestion } from '../../data/journalQuestions'
import { isCorrectEntry, toLines, type JournalInputLine } from '../../lib/journal'

const ROWS = 4
const emptyRows = (): JournalInputLine[] => Array.from({ length: ROWS }, () => ({ account: '', amount: '' }))
const yen = (n: number) => n.toLocaleString('ja-JP')

interface Props {
  question: JournalQuestion
  onAnswered: (correct: boolean) => void
  onNext: () => void
  isLast: boolean
}

/** 本試験（CBT）と同じく、勘定科目をプルダウンで選び金額を入力する仕訳フォーム */
export function JournalForm({ question, onAnswered, onNext, isLast }: Props) {
  const [debit, setDebit] = useState(emptyRows)
  const [credit, setCredit] = useState(emptyRows)
  const [result, setResult] = useState<boolean | null>(null)

  const update = (side: 'debit' | 'credit', i: number, patch: Partial<JournalInputLine>) => {
    const setter = side === 'debit' ? setDebit : setCredit
    setter((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  const submit = () => {
    const correct = isCorrectEntry({ debit: toLines(debit), credit: toLines(credit) }, question.answer)
    setResult(correct)
    onAnswered(correct)
  }

  const answered = result !== null
  const cell = (side: 'debit' | 'credit', i: number) => {
    const row = (side === 'debit' ? debit : credit)[i]
    const label = side === 'debit' ? '借方' : '貸方'
    return (
      <>
        <td>
          <select
            aria-label={`${label}科目${i + 1}`}
            value={row.account}
            disabled={answered}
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
            disabled={answered}
            onChange={(e) => update(side, i, { amount: e.target.value })}
          />
        </td>
      </>
    )
  }

  return (
    <div className="journal">
      <p className="question-text">{question.text}</p>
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
            {Array.from({ length: ROWS }, (_, i) => (
              <tr key={i}>
                {cell('debit', i)}
                {cell('credit', i)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!answered ? (
        <button className="primary" onClick={submit}>
          解答する
        </button>
      ) : (
        <div className={`result ${result ? 'ok' : 'ng'}`}>
          <strong>{result ? '正解！' : '不正解'}</strong>
          <table className="journal-table answer">
            <tbody>
              {Array.from(
                { length: Math.max(question.answer.debit.length, question.answer.credit.length) },
                (_, i) => {
                  const d = question.answer.debit[i]
                  const c = question.answer.credit[i]
                  return (
                    <tr key={i}>
                      <td>{d?.account}</td>
                      <td className="num">{d && yen(d.amount)}</td>
                      <td>{c?.account}</td>
                      <td className="num">{c && yen(c.amount)}</td>
                    </tr>
                  )
                },
              )}
            </tbody>
          </table>
          <p>{question.explanation}</p>
          <button className="primary" onClick={onNext} autoFocus>
            {isLast ? '結果を見る' : '次の問題へ'}
          </button>
        </div>
      )}
    </div>
  )
}
