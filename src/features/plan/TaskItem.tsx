import type { DrillRequest } from '../drill/DrillView'
import { drillFor } from './drillFor'
import type { PlanTask } from './generatePlan'

interface Props {
  task: PlanTask
  done: boolean
  onToggle: () => void
  onDrill: (req: DrillRequest) => void
  onLesson: (topicId: string) => void
  showDetail?: boolean
  /** タイトルの前に付ける日付など（演習の判定には使わない） */
  prefix?: string
}

export function TaskItem({ task, done, onToggle, onDrill, onLesson, showDetail = true, prefix }: Props) {
  const drill = drillFor(task)
  return (
    <li className={`task ${done ? 'done' : ''}`}>
      <label>
        <input type="checkbox" checked={done} onChange={onToggle} />
        <span className="task-title">
          {prefix && `${prefix} `}
          {task.title}
        </span>
        <span className="muted small">{task.minutes}分</span>
      </label>
      {showDetail && <p className="muted small task-detail">{task.detail}</p>}
      {task.kind === 'learn' && task.topicId && (
        <button className="small-btn" onClick={() => onLesson(task.topicId!)}>
          教科書を読む
        </button>
      )}
      {drill && (
        <button className={`small-btn ${task.kind === 'learn' ? 'next-btn' : ''}`} onClick={() => onDrill({ ...drill, task: { id: task.id, title: task.title } })}>
          演習する
        </button>
      )}
    </li>
  )
}
