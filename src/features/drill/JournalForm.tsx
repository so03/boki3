import { useState } from 'react'
import type { JournalQuestion } from '../../data/journalQuestions'
import { JournalAnswerTable, JournalInputTable, type JournalDraft } from './JournalInput'
import { draftDuplicateNote, draftInputError, emptyDraft, isDraftCorrect } from './journalDraft'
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
  // 貸借の不一致などで採点しなかったときのメッセージ。入力を直したら消す
  const [inputError, setInputError] = useState<{ message: string; count: number } | null>(null)
  const setDraft = (d: JournalDraft) => {
    setDraftState(d)
    setInputError(null)
    onDraftChange?.(d)
  }
  const answered = result !== null

  return (
    <div className="journal">
      <p className="question-text">{question.text}</p>
      <JournalInputTable question={question} value={draft} onChange={setDraft} disabled={answered} />
      {!answered ? (
        <>
          {/* スマホで下に固定する answer-bar の外に出し、固定部分が高くなって入力欄を隠さないようにする */}
          {inputError && (
            // 同じエラーでも押すたびに読み上げられるよう、key を変えて作り直す
            <p key={inputError.count} className="error input-error" role="alert">
              {inputError.message}修正してから解答してください。
            </p>
          )}
          {/* スマホでは画面の下に固定し、スクロールしなくても押せるようにする */}
          <div className="answer-bar">
            <button
              className="primary"
              onClick={() => {
                const error = draftInputError(draft)
                if (error) {
                  setInputError((prev) => ({ message: error, count: (prev?.count ?? 0) + 1 }))
                  return
                }
                const correct = isDraftCorrect(question, draft)
                setResult(correct)
                onAnswered(correct)
              }}
            >
              解答する
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={`result ${result ? 'ok' : 'ng'}`}>
            <strong>{result ? '正解！' : '不正解'}</strong>
            {!result && <DuplicateNote question={question} draft={draft} />}
            <JournalAnswerTable question={question} />
            <p>{question.explanation}</p>
            <CopyButton getText={() => journalCopyText(question, { draft, correct: result === true })} />
          </div>
          {/* 「解答する」と同じく、スマホでは画面の下に固定してスクロールせずに次へ進めるようにする。
              正誤も並べて出し、解説を読まなくても結果が分かるようにする */}
          <div className="answer-bar next-bar">
            <strong className={`answer-bar-result ${result ? 'ok' : 'ng'}`} aria-hidden="true">
              {result ? '○ 正解' : '× 不正解'}
            </strong>
            <button className="primary" onClick={onNext} autoFocus>
              {isLast ? '結果を見る' : '次の問題へ'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** 同じ側に同じ科目を2行以上書いて不正解になったとき、その理由を出す */
export function DuplicateNote({ question, draft }: { question: JournalQuestion; draft: JournalDraft }) {
  const note = draftDuplicateNote(question, draft)
  return note ? <p className="duplicate-note">{note}</p> : null
}
