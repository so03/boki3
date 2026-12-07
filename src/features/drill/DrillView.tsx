import { useState } from 'react'
import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import { findTopic, topics } from '../../data/topics'
import { useStoredState } from '../../lib/storage'
import { JournalForm } from './JournalForm'
import { pickWeighted, recordAnswer, topicStats, wrongQuestions, type Records } from './records'

export type DrillRequest =
  | { mode: 'topic'; topicId: string }
  | { mode: 'wrong' }
  | { mode: 'random'; count: number }

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function pickQuestions(req: DrillRequest, records: Records): JournalQuestion[] {
  switch (req.mode) {
    case 'topic':
      // 論点別は弱点を先に、全問出す
      return pickWeighted(journalQuestions.filter((q) => q.topicId === req.topicId), records, Infinity)
    case 'wrong':
      return shuffle(wrongQuestions(journalQuestions, records))
    case 'random':
      return pickWeighted(journalQuestions, records, req.count)
  }
}

function sessionTitle(req: DrillRequest): string {
  switch (req.mode) {
    case 'topic':
      return findTopic(req.topicId)?.name ?? '論点別演習'
    case 'wrong':
      return '間違えた問題の復習'
    case 'random':
      return `仕訳${req.count}問（弱点優先）`
  }
}

interface Props {
  request: DrillRequest | null
  onRequest: (req: DrillRequest | null) => void
}

export function DrillView({ request, onRequest }: Props) {
  const [records, setRecords] = useStoredState<Records>('records', () => ({}))
  if (request) {
    return (
      <DrillSession
        key={JSON.stringify(request)}
        title={sessionTitle(request)}
        questions={pickQuestions(request, records)}
        onAnswered={(id, correct) =>
          setRecords((r) => recordAnswer(r, id, correct, new Date().toISOString()))
        }
        onExit={() => onRequest(null)}
      />
    )
  }

  const wrongCount = wrongQuestions(journalQuestions, records).length
  return (
    <section>
      <h2>論点別演習（仕訳）</h2>
      <div className="actions">
        <button className="primary" onClick={() => onRequest({ mode: 'random', count: 15 })}>
          第1問形式：15問（弱点優先）
        </button>
        <button disabled={wrongCount === 0} onClick={() => onRequest({ mode: 'wrong' })}>
          間違えた問題（{wrongCount}問）
        </button>
      </div>
      <ul className="topic-list">
        {topics.map((t) => {
          const qs = journalQuestions.filter((q) => q.topicId === t.id)
          const s = topicStats(qs, records)
          return (
            <li key={t.id}>
              <div>
                <div className="topic-name">{t.name}</div>
                <div className="muted small">
                  {t.parts.join('・')} ／ 正解 {s.mastered}/{s.total}問
                </div>
              </div>
              <button disabled={qs.length === 0} onClick={() => onRequest({ mode: 'topic', topicId: t.id })}>
                {qs.length === 0 ? '準備中' : '解く'}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface SessionProps {
  title: string
  questions: JournalQuestion[]
  onAnswered: (questionId: string, correct: boolean) => void
  onExit: () => void
}

function DrillSession({ title, questions, onAnswered, onExit }: SessionProps) {
  // 出題中に記録が変わっても問題セットが入れ替わらないよう固定する
  const [fixed] = useState(questions)
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<boolean[]>([])

  if (fixed.length === 0) {
    return (
      <section>
        <h2>{title}</h2>
        <p>出題できる問題がありません。</p>
        <button onClick={onExit}>戻る</button>
      </section>
    )
  }

  if (index >= fixed.length) {
    const correct = results.filter(Boolean).length
    return (
      <section>
        <h2>{title}：結果</h2>
        <p className="big">
          {correct} / {fixed.length} 問正解
        </p>
        {correct < fixed.length && <p>間違えた問題は「間違えた問題」から解き直せます。</p>}
        <button className="primary" onClick={onExit}>
          演習メニューへ
        </button>
      </section>
    )
  }

  const q = fixed[index]
  return (
    <section>
      <div className="session-head">
        <h2>{title}</h2>
        <span className="muted">
          {index + 1} / {fixed.length}
        </span>
        <button className="link" onClick={onExit}>
          中断
        </button>
      </div>
      <JournalForm
        key={q.id}
        question={q}
        isLast={index === fixed.length - 1}
        onAnswered={(correct) => {
          setResults((r) => [...r, correct])
          onAnswered(q.id, correct)
        }}
        onNext={() => setIndex((i) => i + 1)}
      />
    </section>
  )
}
