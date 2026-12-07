import { useState } from 'react'
import type { JournalQuestion } from '../../data/journalQuestions'
import { JournalAnswerTable, JournalInputTable } from './JournalInput'
import { emptyDraft, isDraftCorrect } from './journalDraft'

interface Props {
  question: JournalQuestion
  onAnswered: (correct: boolean) => void
  onNext: () => void
  isLast: boolean
}

/** 本試験（CBT）と同じく、勘定科目をプルダウンで選び金額を入力する仕訳フォーム */
export function JournalForm({ question, onAnswered, onNext, isLast }: Props) {
  const [draft, setDraft] = useState(emptyDraft)
  const [result, setResult] = useState<boolean | null>(null)
  const answered = result !== null

  return (
    <div className="journal">
      <p className="question-text">{question.text}</p>
      <JournalInputTable question={question} value={draft} onChange={setDraft} disabled={answered} />
      {!answered ? (
        <button
          className="primary"
          onClick={() => {
            const correct = isDraftCorrect(question, draft)
            setResult(correct)
            onAnswered(correct)
          }}
        >
          解答する
        </button>
      ) : (
        <div className={`result ${result ? 'ok' : 'ng'}`}>
          <strong>{result ? '正解！' : '不正解'}</strong>
          <JournalAnswerTable question={question} />
          <p>{question.explanation}</p>
          <button className="primary" onClick={onNext} autoFocus>
            {isLast ? '結果を見る' : '次の問題へ'}
          </button>
        </div>
      )}
    </div>
  )
}
