import { useEffect, useRef, useState } from 'react'
import { PASS_LINE } from '../../lib/score'
import { recordWorksheet, type WorksheetRecords } from '../worksheet/records'
import { setExamRunning } from './guard'
import { useStoredState } from '../../lib/storage'
import { gradeWorksheet, isWorksheetTouched, type WorksheetAnswers, type WorksheetResult } from '../../lib/worksheet'
import { formatShort, today } from '../../lib/date'
import { JournalAnswerTable, JournalInputTable, type JournalDraft } from '../drill/JournalInput'
import { emptyDraft, isDraftCorrect, isDraftTouched } from '../drill/journalDraft'
import { DuplicateNote } from '../drill/JournalForm'
import { recordAnswer, type Records } from '../drill/records'
import { loadMockResult, saveMockResult } from '../drill/session'
import { journalQuestions } from '../../data/journalQuestions'
import { worksheets } from '../../data/worksheets'
import { WorksheetBody } from '../worksheet/WorksheetForm'
import { CopyButton } from '../copy/CopyButton'
import { logJournalAnswers, logWorksheetScores } from '../log/studyLog'
import { journalCopyText, worksheetCopyText } from '../../lib/copyText'
import {
  buildMockExam,
  formatClock,
  MOCK_MINUTES,
  PART1_POINTS,
  totalScore,
  type MockExam,
  type MockRecord,
} from './mockExam'

interface Props {
  /** 採点結果を保存・復元する ID */
  session?: string
  onExit: () => void
  /** 戻り先を表すボタンの文言 */
  exitLabel?: string
  /** 第1問の間違えた・空欄の問題を解き直す */
  onRetry: (questionIds: string[]) => void
  /** 採点した（結果画面を開き直したときは呼ばない） */
  onGraded?: () => void
}

interface Graded {
  record: MockRecord
  journal: boolean[]
  /** 第1問の自分の解答（コピー用） */
  drafts: JournalDraft[]
  part2: WorksheetResult[]
  part3: WorksheetResult
  wsAnswers: Record<string, WorksheetAnswers>
}

function grade(
  exam: MockExam,
  journalDrafts: JournalDraft[],
  wsAnswers: Record<string, WorksheetAnswers>,
): Omit<Graded, 'record'> {
  return {
    journal: exam.part1.map((q, i) => isDraftCorrect(q, journalDrafts[i])),
    drafts: journalDrafts,
    part2: exam.part2.map((w) => gradeWorksheet(w, wsAnswers[w.id] ?? {})),
    part3: gradeWorksheet(exam.part3, wsAnswers[exam.part3.id] ?? {}),
    wsAnswers,
  }
}

function isMockRecord(v: unknown): v is MockRecord {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return (
    ['part1', 'part2', 'part3', 'total', 'seconds'].every((k) => typeof r[k] === 'number') &&
    typeof r.passed === 'boolean' &&
    typeof r.at === 'string' &&
    Array.isArray(r.wrongJournalIds)
  )
}

/** 今もある問題だけに絞る（問題が削除・変更された古い記録のため） */
const existingIds = (ids: string[] | undefined) => (ids ?? []).filter((id) => journalQuestions.some((q) => q.id === id))

/** 保存した採点結果から結果画面を作り直す（問題が変わっていたら復元しない） */
function restoreGraded(session: string | undefined): { exam: MockExam; graded: Graded } | null {
  const saved = loadMockResult(session)
  if (!saved) return null
  const { part1Ids, part2Ids, part3Id, drafts, wsAnswers, record } = saved
  if (!Array.isArray(part1Ids) || !Array.isArray(part2Ids) || !Array.isArray(drafts) || drafts.length !== part1Ids.length) return null
  if (typeof wsAnswers !== 'object' || wsAnswers === null || !isMockRecord(record)) return null
  const part1 = part1Ids.map((id) => journalQuestions.find((q) => q.id === id))
  const part2 = part2Ids.map((id) => worksheets.find((w) => w.id === id))
  const part3 = worksheets.find((w) => w.id === part3Id)
  if (part1.some((q) => !q) || part2.some((w) => !w) || !part3) return null
  const exam: MockExam = { part1: part1 as MockExam['part1'], part2: part2 as MockExam['part2'], part3 }
  try {
    return {
      exam,
      graded: {
        ...grade(exam, drafts as JournalDraft[], wsAnswers as Record<string, WorksheetAnswers>),
        // 第1問の正誤は受験時の記録に合わせる。採点のきまりが変わっても、点数・合否と○×が食い違わないようにする
        journal: exam.part1.map((q) => !record.wrongJournalIds.includes(q.id)),
        record,
      },
    }
  } catch {
    return null
  }
}

export function MockView({ session, onExit, exitLabel = '演習メニューへ', onRetry, onGraded }: Props) {
  const [history, setHistory] = useStoredState<MockRecord[]>('mockRecords', () => [])
  const [, setRecords] = useStoredState<Records>('records', () => ({}))
  const [, setWsRecords] = useStoredState<WorksheetRecords>('worksheetRecords', () => ({}))
  // 採点後に別の画面へ移って「戻る」で戻ってきたら、結果画面を開き直す
  const [restored] = useState(() => restoreGraded(session))
  const [exam, setExam] = useState<MockExam | null>(restored?.exam ?? null)
  const [graded, setGraded] = useState<Graded | null>(restored?.graded ?? null)

  if (!exam) {
    return (
      <section>
        <div className="session-head">
          <h2>模擬試験（60分）</h2>
          <button className="link" onClick={onExit}>
            戻る
          </button>
        </div>
        <ul className="ws-list">
          <li>本試験と同じ構成です。第1問 仕訳15問（45点）、第2問 2題（20点）、第3問 1題（35点）。</li>
          <li>制限時間は60分。時間になると自動で採点します。70点以上で合格です。</li>
          <li>時間配分の目安：第1問 20分 → 第3問 25分 → 第2問 15分。電卓と計算用紙を用意しましょう。</li>
          <li>試験中に画面を移動したり再読み込みしたりすると中断されます（確認が出ます）。</li>
          <li>第1問で間違えた・空欄の問題は、結果画面や下の「これまでの結果」から解き直せます。</li>
        </ul>
        <button className="primary" onClick={() => setExam(buildMockExam())}>
          開始する
        </button>
        {history.length > 0 && (
          <>
            <h3>これまでの結果</h3>
            <table className="ws-table">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>第1問</th>
                  <th>第2問</th>
                  <th>第3問</th>
                  <th>合計</th>
                  <th>時間</th>
                  <th>第1問の解き直し</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h) => (
                  <tr key={h.at}>
                    <td>{formatShort(today(new Date(h.at)))}</td>
                    <td className="num">{h.part1}</td>
                    <td className="num">{h.part2}</td>
                    <td className="num">{h.part3}</td>
                    <td className="num">
                      <strong className={h.passed ? 'pass' : 'fail'}>{h.total}</strong>
                    </td>
                    <td className="num">{formatClock(h.seconds)}</td>
                    <td>
                      {existingIds(h.wrongJournalIds).length > 0 && (
                        <button className="link small" onClick={() => onRetry(existingIds(h.wrongJournalIds))}>
                          {existingIds(h.wrongJournalIds).length}問
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    )
  }

  if (graded) return <MockResult exam={exam} graded={graded} onExit={onExit} exitLabel={exitLabel} onRetry={onRetry} />

  return (
    <MockRunner
      exam={exam}
      onFinish={(journalDrafts, wsAnswers, seconds) => {
        const { journal, part2, part3 } = grade(exam, journalDrafts, wsAnswers)
        const at = new Date().toISOString()
        const record: MockRecord = {
          ...totalScore(
            journal.filter(Boolean).length,
            part2.map((r) => r.score),
            part3.score,
          ),
          at,
          seconds,
          wrongJournalIds: exam.part1.filter((_, i) => !journal[i]).map((q) => q.id),
        }
        setHistory((h) => [...h, record])
        // 弱点記録（正答率）には手を付けた問題だけを残す。空欄の問題は結果画面から解き直せる
        setRecords((r) =>
          exam.part1.reduce((acc, q, i) => (isDraftTouched(journalDrafts[i]) ? recordAnswer(acc, q.id, journal[i], at) : acc), r),
        )
        logJournalAnswers(exam.part1.flatMap((q, i) => (isDraftTouched(journalDrafts[i]) ? [[q.topicId, journal[i]] as [string, boolean]] : [])))
        logWorksheetScores(
          [...exam.part2.map((w, i) => [w.id, part2[i].score] as [string, number]), [exam.part3.id, part3.score] as [string, number]].filter(
            ([id]) => isWorksheetTouched(wsAnswers[id]),
          ),
        )
        setWsRecords((rec) =>
          [...exam.part2.map((w, i) => [w.id, part2[i].score] as const), [exam.part3.id, part3.score] as const]
            // 第2問・第3問も、手を付けていない問題は記録しない（最高点・解答回数を未着手の0点で汚さない）
            .filter(([id]) => isWorksheetTouched(wsAnswers[id]))
            .reduce((acc, [id, score]) => recordWorksheet(acc, id, score, at), rec),
        )
        saveMockResult(session, {
          part1Ids: exam.part1.map((q) => q.id),
          part2Ids: exam.part2.map((w) => w.id),
          part3Id: exam.part3.id,
          drafts: journalDrafts,
          wsAnswers,
          record,
        })
        setGraded({ record, journal, drafts: journalDrafts, part2, part3, wsAnswers })
        onGraded?.()
      }}
    />
  )
}

type Page = { kind: 'journal'; index: number } | { kind: 'part2'; index: number } | { kind: 'part3' }

function MockRunner({
  exam,
  onFinish,
}: {
  exam: MockExam
  onFinish: (drafts: JournalDraft[], wsAnswers: Record<string, WorksheetAnswers>, seconds: number) => void
}) {
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [drafts, setDrafts] = useState<JournalDraft[]>(() => exam.part1.map(() => emptyDraft()))
  const [wsAnswers, setWsAnswers] = useState<Record<string, WorksheetAnswers>>({})
  const [page, setPage] = useState<Page>({ kind: 'journal', index: 0 })
  const finished = useRef(false)

  const elapsed = Math.floor((now - startedAt) / 1000)
  const remaining = MOCK_MINUTES * 60 - elapsed

  const finish = () => {
    if (finished.current) return
    finished.current = true
    onFinish(drafts, wsAnswers, Math.min(elapsed, MOCK_MINUTES * 60))
  }

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    setExamRunning(true)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('beforeunload', onBeforeUnload)
      setExamRunning(false)
    }
  }, [])
  useEffect(() => {
    if (remaining <= 0) finish()
  })

  const pages: Page[] = [
    ...exam.part1.map((_, index): Page => ({ kind: 'journal', index })),
    ...exam.part2.map((_, index): Page => ({ kind: 'part2', index })),
    { kind: 'part3' },
  ]
  const pageIndex = pages.findIndex((p) => JSON.stringify(p) === JSON.stringify(page))
  const isAnswered = (i: number) => isDraftTouched(drafts[i])

  const ws = page.kind === 'part2' ? exam.part2[page.index] : page.kind === 'part3' ? exam.part3 : null

  return (
    <section className="mock">
      <div className="mock-bar">
        <span className={`clock ${remaining < 600 ? 'warn' : ''}`}>残り {formatClock(remaining)}</span>
        <button
          className="danger"
          onClick={() => {
            if (window.confirm('試験を終了して採点します。よろしいですか？')) finish()
          }}
        >
          終了して採点
        </button>
      </div>
      <nav className="mock-nav">
        <span className="muted small">第1問</span>
        {exam.part1.map((_, i) => (
          <button
            key={i}
            className={`${page.kind === 'journal' && page.index === i ? 'active' : ''} ${isAnswered(i) ? 'answered' : ''}`}
            onClick={() => setPage({ kind: 'journal', index: i })}
          >
            {i + 1}
          </button>
        ))}
        <span className="muted small">第2問</span>
        {exam.part2.map((_, i) => (
          <button
            key={i}
            className={page.kind === 'part2' && page.index === i ? 'active' : ''}
            onClick={() => setPage({ kind: 'part2', index: i })}
          >
            ({i + 1})
          </button>
        ))}
        <button className={page.kind === 'part3' ? 'active' : ''} onClick={() => setPage({ kind: 'part3' })}>
          第3問
        </button>
      </nav>

      {page.kind === 'journal' && (
        <div className="journal">
          <h3>
            第1問 ({page.index + 1}) <span className="muted small">{PART1_POINTS}点</span>
          </h3>
          <p className="question-text">{exam.part1[page.index].text}</p>
          <JournalInputTable
            key={page.index}
            question={exam.part1[page.index]}
            value={drafts[page.index]}
            onChange={(d) => setDrafts((all) => all.map((x, i) => (i === page.index ? d : x)))}
          />
        </div>
      )}
      {ws && (
        <div>
          <h3>
            {page.kind === 'part2' ? `第2問 (${page.index + 1})` : '第3問'}：{ws.title}{' '}
            <span className="muted small">{ws.maxScore}点</span>
          </h3>
          <WorksheetBody
            key={ws.id}
            worksheet={ws}
            answers={wsAnswers[ws.id] ?? {}}
            onChange={(id, v) => setWsAnswers((all) => ({ ...all, [ws.id]: { ...all[ws.id], [id]: v } }))}
          />
        </div>
      )}

      <div className="actions">
        <button disabled={pageIndex <= 0} onClick={() => setPage(pages[pageIndex - 1])}>
          ← 前へ
        </button>
        <button disabled={pageIndex >= pages.length - 1} onClick={() => setPage(pages[pageIndex + 1])}>
          次へ →
        </button>
      </div>
    </section>
  )
}

function MockResult({
  exam,
  graded,
  onExit,
  exitLabel,
  onRetry,
}: {
  exam: MockExam
  graded: Graded
  onExit: () => void
  exitLabel: string
  onRetry: (questionIds: string[]) => void
}) {
  const { record } = graded
  const noop = () => {}
  return (
    <section>
      <h2>模擬試験の結果</h2>
      <p className={`big ${record.passed ? 'pass' : 'fail'}`}>
        {record.total}点 {record.passed ? '合格ライン到達！' : `不合格（${PASS_LINE}点まであと${PASS_LINE - record.total}点）`}
      </p>
      <table className="ws-table">
        <tbody>
          <tr>
            <th>第1問</th>
            <td className="num">{record.part1} / 45</td>
          </tr>
          <tr>
            <th>第2問</th>
            <td className="num">{record.part2} / 20</td>
          </tr>
          <tr>
            <th>第3問</th>
            <td className="num">{record.part3} / 35</td>
          </tr>
          <tr>
            <th>所要時間</th>
            <td className="num">{formatClock(record.seconds)}</td>
          </tr>
        </tbody>
      </table>
      <div className="actions">
        {record.wrongJournalIds.length > 0 && (
          <button className="primary" onClick={() => onRetry(record.wrongJournalIds)}>
            第1問の間違えた・空欄の問題を解き直す（{record.wrongJournalIds.length}問）
          </button>
        )}
        <button className={record.wrongJournalIds.length > 0 ? '' : 'primary'} onClick={onExit}>
          {exitLabel}
        </button>
      </div>

      <h3>第1問の解答</h3>
      {exam.part1.map((q, i) => (
        <details key={q.id} className={`review ${graded.journal[i] ? 'ok' : 'ng'}`} open={!graded.journal[i]}>
          <summary>
            ({i + 1}) {graded.journal[i] ? '○' : '×'} {q.text}
          </summary>
          {!graded.journal[i] && <DuplicateNote question={q} draft={graded.drafts[i]} />}
          <JournalAnswerTable question={q} />
          <p className="small">{q.explanation}</p>
          <CopyButton getText={() => journalCopyText(q, { draft: graded.drafts[i], correct: graded.journal[i] })} />
        </details>
      ))}
      {[...exam.part2.map((w, i) => ({ w, r: graded.part2[i], label: `第2問 (${i + 1})` })), { w: exam.part3, r: graded.part3, label: '第3問' }].map(
        ({ w, r, label }) => (
          <details key={w.id} className="review">
            <summary>
              {label}：{w.title} {r.score} / {w.maxScore}点
            </summary>
            <WorksheetBody worksheet={w} answers={graded.wsAnswers[w.id] ?? {}} result={r} onChange={noop} />
            <ul className="ws-list">
              {w.explanation.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <CopyButton getText={() => worksheetCopyText(w, graded.wsAnswers[w.id] ?? {}, r.score)} />
          </details>
        ),
      )}
    </section>
  )
}
