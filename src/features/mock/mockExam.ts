import { journalQuestions, type JournalQuestion } from '../../data/journalQuestions'
import { worksheets } from '../../data/worksheets'
import { isPassing } from '../../lib/score'
import type { Worksheet } from '../../lib/worksheet'

export const MOCK_MINUTES = 60
export const PART1_COUNT = 15
export const PART1_POINTS = 3
/** 1つの論点から第1問に出す最大数（偏りを防ぐ） */
const MAX_PER_TOPIC = 3

export interface MockExam {
  part1: JournalQuestion[]
  part2: Worksheet[]
  part3: Worksheet
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * 本試験と同じ構成の模擬試験を組む。
 * 第1問: 仕訳15問×3点＝45点（論点が偏らないよう1論点3問まで）
 * 第2問: 10点の問題を2つ＝20点
 * 第3問: 35点の問題を1つ
 */
export function buildMockExam(rand: () => number = Math.random): MockExam {
  const perTopic = new Map<string, number>()
  const part1: JournalQuestion[] = []
  for (const q of shuffle(journalQuestions, rand)) {
    const c = perTopic.get(q.topicId) ?? 0
    if (c >= MAX_PER_TOPIC) continue
    perTopic.set(q.topicId, c + 1)
    part1.push(q)
    if (part1.length === PART1_COUNT) break
  }
  // 論点の上限で足りないときは上限を超えて補う
  if (part1.length < PART1_COUNT) {
    const used = new Set(part1.map((q) => q.id))
    for (const q of shuffle(journalQuestions, rand)) {
      if (part1.length === PART1_COUNT) break
      if (!used.has(q.id)) part1.push(q)
    }
  }
  const part2 = shuffle(
    worksheets.filter((w) => w.part === '第2問'),
    rand,
  ).slice(0, 2)
  const part3 = shuffle(
    worksheets.filter((w) => w.part === '第3問'),
    rand,
  )[0]
  if (part1.length < PART1_COUNT || part2.length < 2 || !part3) {
    throw new Error('模擬試験を組むための問題が足りません')
  }
  return { part1, part2, part3 }
}

export interface MockScore {
  part1: number
  part2: number
  part3: number
  total: number
  passed: boolean
}

export function totalScore(part1Correct: number, part2Scores: number[], part3Score: number): MockScore {
  const part1 = part1Correct * PART1_POINTS
  const part2 = part2Scores.reduce((s, v) => s + v, 0)
  const total = part1 + part2 + part3Score
  return { part1, part2, part3: part3Score, total, passed: isPassing(total) }
}

export interface MockRecord extends MockScore {
  at: string
  /** 使った時間（秒） */
  seconds: number
  /** 第1問で間違えた問題のID */
  wrongJournalIds: string[]
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
