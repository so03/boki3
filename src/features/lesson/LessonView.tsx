import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { journalQuestions } from '../../data/journalQuestions'
import { findLesson, lessons, type Lesson, type LessonBlock } from '../../data/lessons'
import { findTopic, topics, type Topic } from '../../data/topics'
import type { ISODate } from '../../lib/date'
import { useStoredState } from '../../lib/storage'
import { nextChangedAt } from '../../lib/sync/merge'
import type { DrillRequest } from '../drill/DrillView'
import { topicStats, type Records } from '../drill/records'
import { practiceFor } from './practiceFor'
import { searchLessons, splitQuery } from './search'
import { accountCategory, categoryFromLabel } from '../../data/accounts'
import { AccountName, CategoryBadge } from '../account/AccountBadge'

/** 論点ID → 読了をチェックした日 */
export type LessonsRead = Record<string, ISODate>

interface Props {
  /** 開いている論点。null なら目次 */
  topicId: string | null
  /** 開いたときに表示する見出し（route の section） */
  section?: string
  /** 画面を移動するたびに変わる値。同じ章を開き直したときも見出しへスクロールし直す */
  navId: number
  onOpen: (topicId: string | null, section?: string) => void
  /** 読んでいる見出しが変わったとき（URL に残す） */
  onReading: (section: string | undefined) => void
  onDrill: (req: DrillRequest) => void
  todayDate: ISODate
}

/** 教科書の文字の大きさ（端末ごとの好みなので同期しない） */
type FontSize = 'm' | 'l' | 'xl'
const fontSizes: { id: FontSize; label: string }[] = [
  { id: 'm', label: '標準' },
  { id: 'l', label: '大' },
  { id: 'xl', label: '特大' },
]
const defaultFontSize = (): FontSize => 'm'

const sectionId = (section: string) => `sec-${section}`

export function LessonView(props: Props) {
  const lesson = props.topicId ? findLesson(props.topicId) : undefined
  const topic = props.topicId ? findTopic(props.topicId) : undefined
  if (!lesson || !topic) return <LessonToc onOpen={props.onOpen} />
  return <LessonChapter key={topic.id} {...props} lesson={lesson} topic={topic} />
}

function LessonToc({ onOpen }: { onOpen: Props['onOpen'] }) {
  const [read] = useStoredState<LessonsRead>('lessonsRead', () => ({}))
  const [records] = useStoredState<Records>('records', () => ({}))
  const [query, setQuery] = useState('')
  const hits = useMemo(() => searchLessons(query), [query])
  const terms = useMemo(() => splitQuery(query), [query])
  const readCount = topics.filter((t) => read[t.id]).length

  return (
    <section>
      <h2>教科書</h2>
      <p className="muted small">
        簿記3級（2026年度の出題区分）の論点を、はじめから順に学べます。各章を読んだら、その論点の演習に進みましょう。読了 {readCount}/
        {topics.length}章
      </p>
      <input
        type="search"
        className="lesson-search"
        placeholder="教科書を検索（例：現金過不足、減価償却）"
        aria-label="教科書を検索"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {terms.length > 0 ? (
        <>
          <p className="muted small">
            {hits.length > 0 ? `${hits.length}件${hits.length >= 50 ? '以上' : ''}見つかりました` : '見つかりませんでした'}
          </p>
          <ul className="search-hits">
            {hits.map((h) => (
              <li key={`${h.topicId}-${h.section}`}>
                <button className="search-hit" onClick={() => onOpen(h.topicId, h.section || undefined)}>
                  <span className="search-hit-title">
                    第{h.chapter}章 {h.chapterName} › {h.heading}
                  </span>
                  <span className="search-hit-snippet">{highlight(h.snippet, terms)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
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
      )}
    </section>
  )
}

function LessonChapter({
  lesson,
  topic,
  section,
  navId,
  onOpen,
  onReading,
  onDrill,
  todayDate,
}: Props & { lesson: Lesson; topic: Topic }) {
  const [read, setRead] = useStoredState<LessonsRead>('lessonsRead', () => ({}))
  const [, setReadChangedAt] = useStoredState<Record<string, string>>('lessonsReadChangedAt', () => ({}))
  const [fontSize, setFontSize] = useStoredState<FontSize>('lessonFontSize', defaultFontSize)
  const [active, setActive] = useState<string | null>(null)

  const outline = useMemo(
    () => [
      ...lesson.sections.map((s, i) => ({ id: String(i), label: s.heading })),
      { id: 'summary', label: 'まとめ' },
      { id: 'checks', label: '理解度チェック' },
    ],
    [lesson],
  )

  // 開いたとき（戻る・リロード・検索結果から開いたときも）は指定の見出し、なければ先頭を表示する
  // （読みながら見出しが変わっても URL を書き換えるだけで section は変わらないので、移動したときだけ実行する）
  useEffect(() => {
    const target = section ? document.getElementById(sectionId(section)) : null
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [navId, section])

  // 読んでいる見出しを目次で示し、URL にも残す（リロードや「戻る」で同じ場所に戻れる）
  const onReadingRef = useRef(onReading)
  useEffect(() => {
    onReadingRef.current = onReading
  })
  useEffect(() => {
    let frame = 0
    let last: string | null | undefined
    const update = () => {
      frame = 0
      let current: string | null = null
      for (const o of outline) {
        const el = document.getElementById(sectionId(o.id))
        if (el && el.getBoundingClientRect().top <= 96) current = o.id
      }
      // 最後の見出しは短くて上端まで届かないことがあるので、ページの一番下まで来たら最後の見出しにする
      const atBottom = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      if (atBottom) current = outline[outline.length - 1].id
      if (current === last) return
      last = current
      setActive(current)
      onReadingRef.current(current ?? undefined)
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [outline])

  const goTo = (id: string) => document.getElementById(sectionId(id))?.scrollIntoView()

  const index = lessons.indexOf(lesson)
  const prev = lessons[index - 1]
  const next = lessons[index + 1]
  const practice = practiceFor(topic.id)
  const toggleRead = () => {
    // 付け外しした日時を章ごとに残し、同期で外したチェックが戻らないようにする
    setReadChangedAt((c) => ({ ...c, [topic.id]: nextChangedAt(c) }))
    setRead((r) => {
      const out = { ...r }
      if (out[topic.id]) delete out[topic.id]
      else out[topic.id] = todayDate
      return out
    })
  }

  return (
    <div className="lesson-layout">
      <aside className="lesson-chapters" aria-label="章の一覧">
        <button className="link small" onClick={() => onOpen(null)}>
          目次・検索
        </button>
        <ol>
          {topics.map((t, i) => (
            <li key={t.id}>
              <button
                className={t.id === topic.id ? 'current' : ''}
                aria-current={t.id === topic.id ? 'page' : undefined}
                onClick={() => onOpen(t.id)}
              >
                {i + 1}. {t.name}
                {read[t.id] && <span className="read-dot" title="読了" aria-label="読了" />}
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <article className={`lesson fs-${fontSize}`}>
        <div className="session-head">
          <h2>
            第{index + 1}章 {topic.name}
          </h2>
          <button className="link" onClick={() => onOpen(null)}>
            目次
          </button>
        </div>
        <div className="lesson-meta">
          <p className="muted small">本試験での主な出題：{topic.parts.join('・')}</p>
          <div className="font-size" role="group" aria-label="文字の大きさ">
            <span className="muted small">文字</span>
            {fontSizes.map((f) => (
              <button
                key={f.id}
                className={fontSize === f.id ? 'active' : ''}
                aria-pressed={fontSize === f.id}
                onClick={() => setFontSize(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <p className="lesson-intro">{inline(lesson.intro)}</p>

        {lesson.sections.length > 2 && (
          <nav className="lesson-nav small" aria-label="この章の見出し">
            {lesson.sections.map((s, i) => (
              <button key={s.heading} className="link" onClick={() => goTo(String(i))}>
                {s.heading}
              </button>
            ))}
          </nav>
        )}

        {lesson.sections.map((s, i) => (
          <section key={s.heading} id={sectionId(String(i))}>
            <h3>{s.heading}</h3>
            {s.blocks.map((b, j) => (
              <Block key={j} block={b} />
            ))}
          </section>
        ))}

        <section className="lesson-summary" id={sectionId('summary')}>
          <h3>まとめ</h3>
          <ul>
            {lesson.summary.map((t) => (
              <li key={t}>{inline(t)}</li>
            ))}
          </ul>
        </section>

        <section id={sectionId('checks')}>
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

      <aside className="lesson-outline" aria-label="この章の見出し">
        <div className="muted small">この章の見出し</div>
        <ul>
          {outline.map((o) => (
            <li key={o.id}>
              <button className={active === o.id ? 'active' : ''} onClick={() => goTo(o.id)}>
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}

/** 検索語に一致した部分を <mark> にする */
function highlight(text: string, terms: string[]): ReactNode {
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'))
  return parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>))
}

/** 文中の **太字** を <strong> にする */
function inline(text: string): ReactNode {
  return text.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))
}

const yen = (n: number) => n.toLocaleString('ja-JP')

/** 表のセル。「資産」などの区分名は色分けのラベルにし、勘定科目の列では科目名に区分のラベルを添える */
function TableCell({ text, accountColumn }: { text: string; accountColumn: boolean }) {
  const category = categoryFromLabel(text)
  if (category) return <CategoryBadge category={category} />
  if (accountColumn && accountCategory(text)) return <AccountName name={text} />
  return <>{inline(text)}</>
}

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
    case 'table': {
      // 区分の列（全セルが「資産」などの列）がある表は、科目名の横には重ねて出さない
      const hasCategoryColumn = block.head.some((_, j) =>
        block.rows.every((r) => categoryFromLabel(r[j] ?? '') !== undefined),
      )
      const accountCols = block.head.map((h) => h === '勘定科目' && !hasCategoryColumn)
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
                    <td key={j}>
                      <TableCell text={c} accountColumn={accountCols[j]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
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
                      <td>{d && <AccountName name={d[0]} />}</td>
                      <td className="num">{d && yen(d[1])}</td>
                      <td>{c && <AccountName name={c[0]} />}</td>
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
