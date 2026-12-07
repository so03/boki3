import { journalQuestions } from '../../data/journalQuestions'
import { topics } from '../../data/topics'
import { formatShort, today, type ISODate } from '../../lib/date'
import { PASS_LINE } from '../../lib/score'
import { useStoredState } from '../../lib/storage'
import type { DrillRequest } from '../drill/DrillView'
import type { Records } from '../drill/records'
import type { MockRecord } from '../mock/mockExam'
import type { DoneMap, PlanDay } from '../plan/generatePlan'
import { studyMinutesByDay, topicAccuracy, weakTopics } from './analytics'

interface Props {
  plan: PlanDay[]
  done: DoneMap
  todayDate: ISODate
  onDrill: (req: DrillRequest) => void
  onLesson: (topicId: string) => void
}

/** 横棒（単一系列）。値はバーの外に文字で出す */
function Bar({ value, max, label, mark }: { value: number; max: number; label: string; mark?: number }) {
  return (
    <div className="hbar" title={label}>
      <div className="hbar-fill" style={{ width: `${(value / max) * 100}%` }} />
      {mark !== undefined && <div className="hbar-mark" style={{ left: `${(mark / max) * 100}%` }} />}
    </div>
  )
}

export function AnalyticsView({ plan, done, todayDate, onDrill, onLesson }: Props) {
  const [records] = useStoredState<Records>('records', () => ({}))
  const [mocks] = useStoredState<MockRecord[]>('mockRecords', () => [])

  const rows = topicAccuracy(topics, journalQuestions, records)
  const weak = weakTopics(rows)
  const attempts = rows.reduce((s, r) => s + r.attempts, 0)
  const correct = rows.reduce((s, r) => s + r.correct, 0)
  const tried = rows.reduce((s, r) => s + r.tried, 0)
  const study = studyMinutesByDay(plan, done, todayDate)
  const studyMax = Math.max(60, ...study.map((d) => d.minutes))
  const minutesById = new Map(plan.flatMap((d) => d.tasks.map((t) => [t.id, t.minutes] as const)))
  const studyTotal = Object.keys(done).reduce((s, id) => s + (minutesById.get(id) ?? 0), 0)
  const latestMock = mocks.at(-1)
  const bestMock = mocks.reduce<MockRecord | undefined>((b, m) => (!b || m.total > b.total ? m : b), undefined)

  return (
    <section>
      <h2>学習記録・弱点分析</h2>

      <div className="tiles">
        <div className="tile">
          <div className="muted small">仕訳の正答率</div>
          <div className="tile-value">{attempts ? `${Math.floor((correct / attempts) * 100)}%` : '—'}</div>
          <div className="muted small">
            解いた問題 {tried} / {journalQuestions.length}問
          </div>
        </div>
        <div className="tile">
          <div className="muted small">模擬試験（直近）</div>
          <div className={`tile-value ${latestMock ? (latestMock.passed ? 'pass' : 'fail') : ''}`}>
            {latestMock ? `${latestMock.total}点` : '—'}
          </div>
          <div className="muted small">{bestMock ? `最高 ${bestMock.total}点・${mocks.length}回` : '未受験'}</div>
        </div>
        <div className="tile">
          <div className="muted small">完了した学習（予定時間ベース）</div>
          <div className="tile-value">
            {Math.floor(studyTotal / 60)}時間{studyTotal % 60 ? `${studyTotal % 60}分` : ''}
          </div>
          <div className="muted small">計画のタスクを完了した分（下のグラフは完了日を記録したものだけ）</div>
        </div>
      </div>

      <h3>次にやること</h3>
      {weak.length > 0 ? (
        <ul className="topic-list">
          {weak.map((r) => (
            <li key={r.topic.id}>
              <div>
                <div className="topic-name">{r.topic.name}</div>
                <div className="muted small">
                  正答率 {r.rate}%（{r.correct}/{r.attempts}回）
                </div>
              </div>
              <div className="row-actions">
                <button onClick={() => onLesson(r.topic.id)}>教科書</button>
                <button onClick={() => onDrill({ mode: 'topic', topicId: r.topic.id })}>演習する</button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          {attempts === 0 ? 'まだ演習の記録がありません。今日のタスクから始めましょう。' : '正答率70%未満の論点はありません。模擬試験で通しの練習をしましょう。'}
        </p>
      )}

      <h3>論点別の正答率（仕訳）</h3>
      <table className="chart-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.topic.id}>
              <th scope="row">{r.topic.name}</th>
              <td className="chart-cell">
                {r.rate === null ? (
                  <span className="muted small">未着手</span>
                ) : (
                  <Bar value={r.rate} max={100} mark={70} label={`${r.topic.name}: ${r.rate}%（${r.correct}/${r.attempts}回）`} />
                )}
              </td>
              <td className="num small">{r.rate === null ? '' : `${r.rate}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">縦線は目安の70%。正答率は解答した回数ベース。</p>

      <h3>模擬試験の推移</h3>
      {mocks.length === 0 ? (
        <p className="muted small">まだ受験していません。</p>
      ) : (
        <>
          <table className="chart-table">
            <tbody>
              {mocks.map((m, i) => (
                <tr key={m.at}>
                  <th scope="row">
                    {i + 1}回目 {formatShort(today(new Date(m.at)))}
                  </th>
                  <td className="chart-cell">
                    <Bar
                      value={m.total}
                      max={100}
                      mark={PASS_LINE}
                      label={`${m.total}点（第1問 ${m.part1}・第2問 ${m.part2}・第3問 ${m.part3}）`}
                    />
                  </td>
                  <td className="num small">
                    <span className={m.passed ? 'pass' : 'fail'}>{m.total}点</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">縦線は合格点の{PASS_LINE}点。</p>
        </>
      )}

      <h3>直近14日の学習（完了したタスクの予定時間）</h3>
      <div className="columns" role="img" aria-label="直近14日の学習時間">
        {study.map((d) => (
          <div key={d.date} className="column" title={`${formatShort(d.date)}: ${d.minutes}分`}>
            <div className="column-track">
              <div className="column-fill" style={{ height: `${(d.minutes / studyMax) * 100}%` }} />
            </div>
            <div className="column-label">{Number(d.date.slice(8))}</div>
          </div>
        ))}
      </div>
    </section>
  )
}
