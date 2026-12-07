import { formatShort, type ISODate } from '../../lib/date'
import type { DrillRequest } from '../drill/DrillView'
import { phaseLabels, type DoneMap, type PlanDay } from './generatePlan'
import { TaskItem } from './TaskItem'

interface Props {
  plan: PlanDay[]
  todayDate: ISODate
  done: DoneMap
  onToggle: (taskId: string) => void
  onDrill: (req: DrillRequest) => void
  onLesson: (topicId: string) => void
}

export function PlanView({ plan, todayDate, done, onToggle, onDrill, onLesson }: Props) {
  if (plan.length === 0) return <p>受験日を設定すると学習計画が作られます。</p>
  return (
    <section>
      <h2>学習計画（{plan.length}日間）</h2>
      <ol className="plan">
        {plan.map((day, i) => {
          const allDone = day.tasks.every((t) => done[t.id])
          const newPhase = i === 0 || plan[i - 1].phase !== day.phase
          return (
            <li key={day.date} className={`plan-day ${day.date === todayDate ? 'today' : ''}`}>
              {newPhase && <h3 className="phase">{phaseLabels[day.phase]}</h3>}
              <div className={day.date === todayDate ? 'today-box' : ''}>
              <div className="plan-date">
                {day.dayNumber}日目 {formatShort(day.date)} {allDone && '✓'}
                {day.date === todayDate && <span className="badge">今日</span>}
              </div>
              <ul className="task-list">
                {day.tasks.map((t) => (
                  <TaskItem
                    key={t.id}
                    task={t}
                    done={!!done[t.id]}
                    onToggle={() => onToggle(t.id)}
                    onDrill={onDrill} onLesson={onLesson}
                    showDetail={false}
                  />
                ))}
              </ul>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
