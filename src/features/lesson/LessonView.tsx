import { Fragment, type ReactNode } from 'react'
import { journalQuestions } from '../../data/journalQuestions'
import { findLesson, lessons, type LessonBlock } from '../../data/lessons'
import { findTopic, topics } from '../../data/topics'
import type { ISODate } from '../../lib/date'
import { useStoredState } from '../../lib/storage'
import type { DrillRequest } from '../drill/DrillView'
import { topicStats, type Records } from '../drill/records'
import { practiceFor } from './practiceFor'

/** 論点ID → 読了をチェックした日 */
export type LessonsRead = Record<string, ISODate>

interface Props {
  /** 開いている論点。null なら目次 */
  topicId: string | null
  onOpen: (topicId: string | null) => void
  onDrill: (req: DrillRequest) => void
  todayDate: ISODate
}

export function LessonView({ topicId, onOpen, onDrill, todayDate }: Props) {
  const [read, setRead] = useStoredState<LessonsRead>('lessonsRead', () => ({}))
  const [records] = useStoredState<Records>('records', () => ({}))
  const lesson = topicId ? findLesson(topicId) : undefined
  const topic = topicId ? findTopic(topicId) : undefined

  if (!lesson || !topic) {
    const readCount = topics.filter((t) => read[t.id]).length
    return (
      <section>
        <h2>教科書</h2>
        <p className="muted small">
          簿記3級（2026年度の出題区分）の論点を、はじめから順に学べます。各章を読んだら、その論点の演習に進みましょう。読了 {readCount}/
          {topics.length}章
        </p>
        <ol className="topic-list lesson-toc">
          {topics.map((t, i) => {
            const s = topicStats(
              journalQuestions.filter((q) => q.topicId === t.id),
              records,
            )
            return (
              <li key={t.id}>
                <div>
                  <div className="topic-name">
                    {i + 1}. {t.name} {read[t.id] && <span className="read-mark">読了</span>}
                  </div>
                  <div className="muted small">
                    {t.parts.join('・')}
                    {s.total > 0 && ` ／ 仕訳 正解 ${s.mastered}/${s.total}問`}
                  </div>
                </div>
                <button onClick={() => onOpen(t.id)}>読む</button>
              </li>
            )
          })}
        </ol>
      </section>
    )
  }

  const index = lessons.indexOf(lesson)
  const prev = lessons[index - 1]
  const next = lessons[index + 1]
  const practice = practiceFor(topic.id)
  const toggleRead = () =>
    setRead((r) => {
      const out = { ...r }
      if (out[topic.id]) delete out[topic.id]
      else out[topic.id] = todayDate
      return out
    })

  return (
    <article className="lesson">
      <div className="session-head">
        <h2>
          第{index + 1}章 {topic.name}
        </h2>
        <button className="link" onClick={() => onOpen(null)}>
          目次
        </button>
      </div>
      <p className="muted small">本試験での主な出題：{topic.parts.join('・')}</p>
      <p className="lesson-intro">{inline(lesson.intro)}</p>

      {lesson.sections.length > 2 && (
        <nav className="lesson-nav small">
          {lesson.sections.map((s, i) => (
            <a key={s.heading} href={`#sec-${i}`}>
              {s.heading}
            </a>
          ))}
        </nav>
      )}

      {lesson.sections.map((s, i) => (
        <section key={s.heading} id={`sec-${i}`}>
          <h3>{s.heading}</h3>
          {s.blocks.map((b, j) => (
            <Block key={j} block={b} />
          ))}
        </section>
      ))}

      <section className="lesson-summary">
        <h3>まとめ</h3>
        <ul>
          {lesson.summary.map((t) => (
            <li key={t}>{inline(t)}</li>
          ))}
        </ul>
      </section>

      <section>
        <h3>理解度チェック</h3>
        {lesson.checks.map((c) => (
          <details key={c.q} className="review lesson-check">
            <summary>{inline(c.q)}</summary>
            <p>{inline(c.a)}</p>
          </details>
        ))}
      </section>

      <section className="lesson-next">
        <h3>演習で定着させる</h3>
        <label className="read-toggle">
          <input type="checkbox" checked={!!read[topic.id]} onChange={toggleRead} /> この章を読み終えた
        </label>
        <div className="actions">
          {practice.map((p, i) => (
            <button key={p.label} className={i === 0 ? 'primary' : ''} onClick={() => onDrill(p.request)}>
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <div className="lesson-pager">
        {prev ? (
          <button onClick={() => onOpen(prev.topicId)}>← {findTopic(prev.topicId)?.name}</button>
        ) : (
          <span />
        )}
        {next && <button onClick={() => onOpen(next.topicId)}>{findTopic(next.topicId)?.name} →</button>}
      </div>
    </article>
  )
}

/** 文中の **太字** を <strong> にする */
function inline(text: string): ReactNode {
  return text.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))
}

const yen = (n: number) => n.toLocaleString('ja-JP')

function Block({ block }: { block: LessonBlock }) {
  switch (block.kind) {
    case 'p':
      return <p>{inline(block.text)}</p>
    case 'list':
      return (
        <ul>
          {block.items.map((t) => (
            <li key={t}>{inline(t)}</li>
          ))}
        </ul>
      )
    case 'point':
      return (
        <div className="callout point">
          <strong>ポイント</strong>
          <p>{inline(block.text)}</p>
        </div>
      )
    case 'caution':
      return (
        <div className="callout caution">
          <strong>注意</strong>
          <p>{inline(block.text)}</p>
        </div>
      )
    case 'table':
      return (
        <div className="table-wrap">
          <table className="ws-table lesson-table">
            {block.caption && <caption>{block.caption}</caption>}
            <thead>
              <tr>
                {block.head.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{inline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'entry': {
      const rows = Math.max(block.debit.length, block.credit.length)
      return (
        <figure className="lesson-entry">
          {block.caption && <figcaption>{inline(block.caption)}</figcaption>}
          <div className="table-wrap">
            <table className="journal-table">
              <thead>
                <tr>
                  <th>借方科目</th>
                  <th>金額</th>
                  <th>貸方科目</th>
                  <th>金額</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rows }, (_, i) => {
                  const d = block.debit[i]
                  const c = block.credit[i]
                  return (
                    <tr key={i}>
                      <td>{d?.[0]}</td>
                      <td className="num">{d && yen(d[1])}</td>
                      <td>{c?.[0]}</td>
                      <td className="num">{c && yen(c[1])}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {block.note && <p className="muted small">{inline(block.note)}</p>}
        </figure>
      )
    }
  }
}
