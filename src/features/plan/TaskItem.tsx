import type { DrillRequest } from '../drill/DrillView'
import { drillFor } from './drillFor'
import type { PlanTask } from './generatePlan'

interface Props {
  task: PlanTask
  done: boolean
  onToggle: () => void
  onDrill: (req: DrillRequest) => void
  showDetail?: boolean
}

export function TaskItem({ task, done, onToggle, onDrill, showDetail = true }: Props) {
  const drill = drillFor(task)
  return (
    <li className={`task ${done ? 'done' : ''}`}>
      <label>
        <input type="checkbox" checked={done} onChange={onToggle} />
        <span className="task-title">{task.title}</span>
        <span className="muted small">{task.minutes}分</span>
      </label>
      {showDetail && <p className="muted small task-detail">{task.detail}</p>}
      {drill && (
        <button className="small-btn" onClick={() => onDrill(drill)}>
          演習する
        </button>
      )}
    </li>
  )
}
