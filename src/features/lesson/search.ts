import { lessons, type Lesson, type LessonBlock } from '../../data/lessons'
import { findTopic } from '../../data/topics'

/** 検索結果の1件（章の中の1つの見出しにまとめる） */
export interface LessonHit {
  topicId: string
  chapter: number
  chapterName: string
  /** 見出しの場所（route の section と同じ） */
  section: string
  heading: string
  /** 最初に一致した箇所の前後 */
  snippet: string
}

interface Passage {
  topicId: string
  chapter: number
  section: string
  heading: string
  text: string
}

const stripMarks = (s: string) => s.replaceAll('**', '')
const yen = (n: number) => n.toLocaleString('ja-JP')

function blockText(b: LessonBlock): string[] {
  switch (b.kind) {
    case 'p':
    case 'point':
    case 'caution':
      return [b.text]
    case 'list':
      return b.items
    case 'table':
      return [b.caption ?? '', b.head.join(' '), ...b.rows.map((r) => r.join(' '))]
    case 'entry':
      return [
        b.caption ?? '',
        [...b.debit, ...b.credit].map(([account, amount]) => `${account} ${yen(amount)}`).join(' '),
        b.note ?? '',
      ]
  }
}

function passagesOf(lesson: Lesson, chapter: number): Passage[] {
  const base = { topicId: lesson.topicId, chapter }
  return [
    { ...base, section: '', heading: 'この章で学ぶこと', text: lesson.intro },
    ...lesson.sections.map((s, i) => ({
      ...base,
      section: String(i),
      heading: s.heading,
      text: s.blocks.flatMap(blockText).join('\n'),
    })),
    { ...base, section: 'summary', heading: 'まとめ', text: lesson.summary.join('\n') },
    {
      ...base,
      section: 'checks',
      heading: '理解度チェック',
      text: lesson.checks.flatMap((c) => [c.q, c.a]).join('\n'),
    },
  ].map((p) => ({ ...p, text: stripMarks(p.text).replace(/\s*\n\s*/g, ' ') }))
}

const allPassages: Passage[] = lessons.flatMap((l, i) => passagesOf(l, i + 1))

/** 全角英数・半角カナなどの表記ゆれをそろえて小文字にする（文字数は変わることがあるので比較専用） */
const normalize = (s: string) => s.normalize('NFKC').toLowerCase()

/** 検索語を空白で区切る（全角空白も区切りとして扱う） */
export function splitQuery(query: string): string[] {
  return normalize(query)
    .split(/\s+/)
    .filter((t) => t !== '')
}

function makeSnippet(text: string, term: string, width = 40): string {
  // NFKC で長さが変わる文字は教科書にほぼないため、元の文字列でも位置はおおむね合う
  const at = Math.max(0, normalize(text).indexOf(term))
  const start = Math.max(0, at - width)
  const end = Math.min(text.length, at + term.length + width * 2)
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}

/** 教科書の全章から、すべての検索語を含む見出しを探す */
export function searchLessons(query: string, limit = 50): LessonHit[] {
  const terms = splitQuery(query)
  if (terms.length === 0) return []
  const hits: LessonHit[] = []
  for (const p of allPassages) {
    // 見出しも検索対象にする（抜粋は本文から作る）
    const text = normalize(`${p.heading} ${p.text}`)
    if (!terms.every((t) => text.includes(t))) continue
    hits.push({
      topicId: p.topicId,
      chapter: p.chapter,
      chapterName: findTopic(p.topicId)?.name ?? '',
      section: p.section,
      heading: p.heading,
      snippet: makeSnippet(p.text, terms.find((t) => normalize(p.text).includes(t)) ?? ''),
    })
    if (hits.length >= limit) break
  }
  return hits
}
