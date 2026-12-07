import { journalQuestions } from '../../data/journalQuestions'
import { worksheets } from '../../data/worksheets'
import type { DrillRequest } from '../drill/DrillView'

export interface PracticeLink {
  label: string
  request: DrillRequest
}

/** 論点の教科書を読んだ後に解く演習（仕訳の論点別演習＋同じ論点の第2問・第3問形式） */
export function practiceFor(topicId: string): PracticeLink[] {
  const links: PracticeLink[] = []
  const count = journalQuestions.filter((q) => q.topicId === topicId).length
  if (count > 0) links.push({ label: `仕訳の論点別演習（${count}問）`, request: { mode: 'topic', topicId } })
  for (const w of worksheets.filter((w) => w.topicId === topicId)) {
    links.push({ label: `${w.part}：${w.title}`, request: { mode: 'worksheet', part: w.part, id: w.id } })
  }
  // 試算表は専用の問題がないため、第3問形式の一覧へ
  if (topicId === 'trial-balance') links.push({ label: '第3問形式の問題一覧', request: { mode: 'worksheet', part: '第3問' } })
  return links
}
