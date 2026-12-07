import { journalQuestions } from '../../data/journalQuestions'
import type { DrillRequest } from '../drill/DrillView'
import type { PlanTask } from './generatePlan'

/** タスクから開ける演習。なければ null。 */
export function drillFor(task: PlanTask): DrillRequest | null {
  if (task.kind === 'review' || task.kind === 'final') {
    return task.title.includes('間違えた') ? { mode: 'wrong' } : null
  }
  if (task.kind === 'practice' && task.title.startsWith('第1問')) return { mode: 'random', count: 15 }
  if (task.kind === 'learn' && task.topicId && journalQuestions.some((q) => q.topicId === task.topicId)) {
    return { mode: 'topic', topicId: task.topicId }
  }
  return null
}
