import { useEffect, useState } from 'react'
import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import { findTopic, topics } from '../../data/topics'
import { worksheets } from '../../data/worksheets'
import { useStoredState } from '../../lib/storage'
import type { Worksheet } from '../../lib/worksheet'
import { recordWorksheet, type WorksheetRecords } from '../worksheet/records'
import { WorksheetForm } from '../worksheet/WorksheetForm'
import { MockView } from '../mock/MockView'
import { JournalForm } from './JournalForm'
import type { JournalDraft } from './JournalInput'
import { isDraftTouched } from './journalDraft'
import {
  discardPausedDrill,
  finishCurrentDrill,
  loadPausedDrill,
  loadWorksheetDraft,
  restoreSession,
  saveSession,
  setCurrentDrill,
  type DrillRequest,
} from './session'
import { pickWeighted, recordAnswer, topicStats, wrongQuestions, type Records } from './records'

export type { DrillRequest } from './session'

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
    case 'ids':
      return req.ids.flatMap((id) => journalQuestions.find((q) => q.id === id) ?? [])
    case 'random':
      return pickWeighted(journalQuestions, records, req.count)
    case 'worksheet':
    case 'mock':
      return []
  }
}

function sessionTitle(req: DrillRequest): string {
  switch (req.mode) {
    case 'topic':
      return findTopic(req.topicId)?.name ?? '論点別演習'
    case 'wrong':
      return '間違えた問題の復習'
    case 'ids':
      return '模擬試験の解き直し'
    case 'random':
      return `仕訳${req.count}問（弱点優先）`
    case 'worksheet':
      return `${req.part}形式`
    case 'mock':
      return '模擬試験'
  }
}

interface Props {
  request: DrillRequest | null
  onRequest: (req: DrillRequest | null) => void
  onLesson: (topicId: string) => void
}

export function DrillView({ request, onRequest, onLesson }: Props) {
  const [records, setRecords] = useStoredState<Records>('records', () => ({}))
  const [wsRecords, setWsRecords] = useStoredState<WorksheetRecords>('worksheetRecords', () => ({}))

  if (request?.mode === 'mock')
    return (
      <MockView
        key={request.session}
        session={request.session}
        onExit={() => onRequest(null)}
        onRetry={(ids) => onRequest({ mode: 'ids', ids })}
      />
    )

  if (request?.mode === 'worksheet') {
    const ws = request.id ? worksheets.find((w) => w.id === request.id) : undefined
    if (ws) {
      return (
        <section>
          <div className="session-head">
            <h2>
              {ws.part}：{ws.title}
            </h2>
            <button className="link" onClick={() => onRequest({ mode: 'worksheet', part: ws.part })}>
              中断
            </button>
          </div>
          <WorksheetForm
            key={ws.id}
            worksheet={ws}
            keepDraft
            onGraded={(r) => setWsRecords((rec) => recordWorksheet(rec, ws.id, r.score, new Date().toISOString()))}
            onDone={() => onRequest({ mode: 'worksheet', part: ws.part })}
            doneLabel="問題一覧へ"
          />
        </section>
      )
    }
    return (
      <section>
        <div className="session-head">
          <h2>{request.part}形式の問題</h2>
          <button className="link" onClick={() => onRequest(null)}>
            演習メニューへ
          </button>
        </div>
        <WorksheetList part={request.part} records={wsRecords} onOpen={(id) => onRequest({ ...request, id })} />
      </section>
    )
  }

  if (request) {
    return (
      <DrillSession
        key={JSON.stringify(request)}
        request={request}
        title={sessionTitle(request)}
        session={request.session}
        questions={pickQuestions(request, records)}
        onAnswered={(id, correct) =>
          setRecords((r) => recordAnswer(r, id, correct, new Date().toISOString()))
        }
        onExit={() => onRequest(null)}
        onLesson={onLesson}
      />
    )
  }

  return <DrillMenu records={records} wsRecords={wsRecords} onRequest={onRequest} onLesson={onLesson} />
}

function DrillMenu({
  records,
  wsRecords,
  onRequest,
  onLesson,
}: {
  records: Records
  wsRecords: WorksheetRecords
  onRequest: (req: DrillRequest | null) => void
  onLesson: (topicId: string) => void
}) {
  const [paused, setPaused] = useState(loadPausedDrill)
  const wrongCount = wrongQuestions(journalQuestions, records).length
  return (
    <section>
      <h2>演習</h2>
      {paused && (
        <div className="paused">
          <div>
            <strong>中断中：</strong>
            {sessionTitle(paused.request)}
            <div className="muted small">
              {paused.position}問目から（全{paused.total}問）
            </div>
          </div>
          <div className="row-actions">
            <button
              className="link"
              onClick={() => {
                if (!window.confirm('中断中の演習をやめますか？（解いた問題の正誤は記録済みです）')) return
                discardPausedDrill()
                setPaused(null)
              }}
            >
              やめる
            </button>
            <button className="primary" onClick={() => onRequest(paused.request)}>
              続きから
            </button>
          </div>
        </div>
      )}
      <div className="actions">
        <button className="primary" onClick={() => onRequest({ mode: 'mock' })}>
          模擬試験（60分）
        </button>
        <button onClick={() => onRequest({ mode: 'random', count: 15 })}>
          第1問形式：15問（弱点優先）
        </button>
        <button disabled={wrongCount === 0} onClick={() => onRequest({ mode: 'wrong' })}>
          間違えた問題（{wrongCount}問）
        </button>
      </div>
      <h3>第2問・第3問形式</h3>
      <WorksheetList records={wsRecords} onOpen={(id) => {
        const ws = worksheets.find((w) => w.id === id)!
        onRequest({ mode: 'worksheet', part: ws.part, id })
      }} />
      <h3>論点別（仕訳）</h3>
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
              <div className="row-actions">
                <button onClick={() => onLesson(t.id)}>教科書</button>
                <button disabled={qs.length === 0} onClick={() => onRequest({ mode: 'topic', topicId: t.id })}>
                  {qs.length === 0 ? '準備中' : '解く'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface SessionProps {
  request: DrillRequest
  title: string
  /** 進み具合を保存・復元する ID */
  session?: string
  questions: JournalQuestion[]
  onAnswered: (questionId: string, correct: boolean) => void
  onExit: () => void
  onLesson: (topicId: string) => void
}

function DrillSession({ request, title, session, questions, onAnswered, onExit, onLesson }: SessionProps) {
  // 途中で教科書を開いて戻ってきたら、解いていた問題・入力内容・解説の表示まで復元する
  const [saved] = useState(() => restoreSession(session))
  // 出題中に記録が変わっても問題セットが入れ替わらないよう固定する
  const [fixed] = useState(() => saved?.questions ?? questions)
  const [results, setResults] = useState<boolean[]>(() => saved?.results ?? [])
  const [index, setIndex] = useState(() => saved?.index ?? 0)
  const [draft, setDraft] = useState<JournalDraft | undefined>(() => saved?.draft)

  useEffect(() => {
    saveSession(session, { questionIds: fixed.map((q) => q.id), results, index, draft })
    // 最後まで解いたら「続きから」に出さない。途中なら、中断・画面移動のあとに演習メニューから再開できるようにする
    // （1問目を開いただけなら、前に中断した演習を残しておく）
    if (index >= fixed.length) finishCurrentDrill(session)
    else if (results.length > 0 || (draft && isDraftTouched(draft))) setCurrentDrill(request)
  }, [request, session, fixed, results, index, draft])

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
        initialDraft={draft}
        initialResult={index < results.length ? results[index] : null}
        onDraftChange={setDraft}
        onAnswered={(correct) => {
          setResults((r) => [...r, correct])
          onAnswered(q.id, correct)
        }}
        onNext={() => {
          setIndex((i) => i + 1)
          setDraft(undefined)
        }}
      />
      <p className="small">
        <button className="link" onClick={() => onLesson(q.topicId)}>
          教科書で「{findTopic(q.topicId)?.name}」を確認する
        </button>
      </p>
    </section>
  )
}

function WorksheetList({
  part,
  records,
  onOpen,
}: {
  part?: Worksheet['part']
  records: WorksheetRecords
  onOpen: (id: string) => void
}) {
  const list = part ? worksheets.filter((w) => w.part === part) : worksheets
  return (
    <ul className="topic-list">
      {list.map((w) => {
        const r = records[w.id]
        const inProgress = !!loadWorksheetDraft(w)
        return (
          <li key={w.id}>
            <div>
              <div className="topic-name">
                {w.part}：{w.title}
              </div>
              <div className="muted small">
                {w.maxScore}点満点 ／ {r ? `最高 ${r.bestScore}点（${r.attempts}回）` : '未着手'}
                {inProgress && <span className="tag">入力途中</span>}
              </div>
            </div>
            <button onClick={() => onOpen(w.id)}>{inProgress ? '続きから' : '解く'}</button>
          </li>
        )
      })}
    </ul>
  )
}
