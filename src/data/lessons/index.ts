import { basics } from './basics'
import { cash } from './cash'
import { closing } from './closing'
import { equityTax } from './equityTax'
import { fixedAssets } from './fixedAssets'
import { merchandise } from './merchandise'
import { otherClaims } from './otherClaims'
import { receivables } from './receivables'
import { revenueExpense } from './revenueExpense'
import { statements } from './statements'
import { trialBalance } from './trialBalance'
import type { Lesson } from './types'
import { vouchersBooks } from './vouchersBooks'

export type { Lesson, LessonBlock, LessonCheck, LessonSection, EntryRow } from './types'

/**
 * 論点ごとの教科書（2026年度＝2027年3月までの試験の出題区分に基づく）。
 * 論点マスタ（topics.ts）と1対1。内容を追加・変更したら docs/DEVELOPMENT.md の手順でレビューする。
 */
export const lessons: Lesson[] = [
  basics,
  cash,
  merchandise,
  receivables,
  otherClaims,
  fixedAssets,
  equityTax,
  revenueExpense,
  vouchersBooks,
  trialBalance,
  closing,
  statements,
]

export function findLesson(topicId: string): Lesson | undefined {
  return lessons.find((l) => l.topicId === topicId)
}
