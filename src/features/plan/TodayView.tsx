import { useEffect, useState } from 'react'
import { diffDays, formatShort, type ISODate } from '../../lib/date'
import { PausedDrillBanner, type DrillRequest } from '../drill/DrillView'
import { loadPausedDrill } from '../drill/session'
import { catchUp } from '../analytics/analytics'
import { phaseLabels, summarizeProgress, type DoneMap, type PlanDay } from './generatePlan'
import { TaskItem } from './TaskItem'
import { DiaryInput, TodayStudyTime } from '../log/LogView'

interface Props {
  plan: PlanDay[]
  todayDate: ISODate
  examDate: ISODate
  done: DoneMap
  onToggle: (taskId: string) => void
  onDrill: (req: DrillRequest) => void
  onLesson: (topicId: string) => void
  onOpenPlan: () => void
}

export function TodayView({ plan, todayDate, examDate, done, onToggle, onDrill, onLesson, onOpenPlan }: Props) {
  const daysLeft = diffDays(todayDate, examDate)
  const progress = summarizeProgress(plan, done, todayDate)
  const day = plan.find((d) => d.date === todayDate)
  const behind = catchUp(plan, done, todayDate, examDate)
  const overdue = plan.filter((d) => diffDays(d.date, todayDate) > 0 && d.tasks.some((t) => !done[t.id]))
  // 演習を「中断」するとこの画面に戻ってくることが多いので、続きからもここで出す
  const [paused, setPaused] = useState(loadPausedDrill)
  useEffect(() => {
    // 別のタブで解き終わった・やめたときに出しっぱなしにしない
    const refresh = () => setPaused(loadPausedDrill())
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return (
    <section>
      <div className="countdown">
        {daysLeft > 0 ? (
          <>
            試験（{formatShort(examDate)}）まで <strong>あと{daysLeft}日</strong>
          </>
        ) : daysLeft === 0 ? (
          <strong>今日は試験日です。落ち着いていきましょう！</strong>
        ) : (
          <>試験日を過ぎました。設定から次の受験日を登録できます。</>
        )}
      </div>

      <div className="progress">
        <div className="progress-bar" style={{ width: `${progress.percent}%` }} />
      </div>
      <p className="muted small">
        計画全体の進捗 {progress.percent}%（{progress.doneTasks}/{progress.totalTasks} タスク）
      </p>

      {paused && <PausedDrillBanner paused={paused} onResume={onDrill} onDiscard={() => setPaused(null)} />}

      {day ? (
        <>
          <h2>
            今日のタスク <span className="muted small">{day.dayNumber}日目・{phaseLabels[day.phase]}</span>
          </h2>
          <ul className="task-list">
            {day.tasks.map((t) => (
              <TaskItem key={t.id} task={t} done={!!done[t.id]} onToggle={() => onToggle(t.id)} onDrill={onDrill} onLesson={onLesson} />
            ))}
          </ul>
        </>
      ) : (
        daysLeft > 0 && <p>今日の予定はありません。</p>
      )}

      <div className="today-diary">
        <TodayStudyTime todayDate={todayDate} />
        <DiaryInput date={todayDate} placeholder="今日のひとこと（つまずいたこと・気づいたこと・気分など）" />
      </div>

      {overdue.length > 0 && (
        <div className="notice">
          <strong>未完了のタスクが {progress.overdueTasks} 件あります。</strong>
          {overdue.length > 3 && <span className="muted small">（直近3日分を表示）</span>}
          {behind.extraPerDay > 0 && (
            <p className="small">
              遅れは合計 {behind.overdueMinutes}分です。残り{behind.remainingDays}日で取り戻すには、1日あたり約
              {behind.extraPerDay}分の上乗せが目安です。
            </p>
          )}
          <ul className="task-list">
            {overdue.slice(-3).flatMap((d) =>
              d.tasks
                .filter((t) => !done[t.id])
                .map((t) => (
                  <TaskItem
                    key={t.id}
                    task={t}
                    prefix={formatShort(d.date)}
                    done={false}
                    onToggle={() => onToggle(t.id)}
                    onDrill={onDrill} onLesson={onLesson}
                    showDetail={false}
                  />
                )),
            )}
          </ul>
          <button className="link" onClick={onOpenPlan}>
            計画全体を見る
          </button>
        </div>
      )}
    </section>
  )
}
