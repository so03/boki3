import { useState } from 'react'
import type { JournalQuestion } from '../../data/journalQuestions'
import { JournalAnswerTable, JournalInputTable, type JournalDraft } from './JournalInput'
import { emptyDraft, isDraftCorrect } from './journalDraft'
import { CopyButton } from '../copy/CopyButton'
import { journalCopyText } from '../../lib/copyText'

interface Props {
  question: JournalQuestion
  onAnswered: (correct: boolean) => void
  onNext: () => void
  isLast: boolean
  /** 途中から再開するときの入力内容と、解答済みならその正誤 */
  initialDraft?: JournalDraft
  initialResult?: boolean | null
  onDraftChange?: (draft: JournalDraft) => void
}

/** 本試験（CBT）と同じく、勘定科目をプルダウンで選び金額を入力する仕訳フォーム */
export function JournalForm({ question, onAnswered, onNext, isLast, initialDraft, initialResult = null, onDraftChange }: Props) {
  const [draft, setDraftState] = useState(() => initialDraft ?? emptyDraft())
  const [result, setResult] = useState<boolean | null>(initialResult)
  const setDraft = (d: JournalDraft) => {
    setDraftState(d)
    onDraftChange?.(d)
  }
  const answered = result !== null

  return (
    <div className="journal">
      <p className="question-text">{question.text}</p>
      <JournalInputTable question={question} value={draft} onChange={setDraft} disabled={answered} />
      {!answered ? (
        // スマホでは画面の下に固定し、スクロールしなくても押せるようにする
        <div className="answer-bar">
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
        </div>
      ) : (
        <div className={`result ${result ? 'ok' : 'ng'}`}>
          <strong>{result ? '正解！' : '不正解'}</strong>
          <JournalAnswerTable question={question} />
          <p>{question.explanation}</p>
          <CopyButton getText={() => journalCopyText(question, { draft, correct: result === true })} />
          <button className="primary" onClick={onNext} autoFocus>
            {isLast ? '結果を見る' : '次の問題へ'}
          </button>
        </div>
      )}
    </div>
  )
}
