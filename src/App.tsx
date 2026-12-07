import { useEffect, useMemo, useState } from 'react'
import { addDays, today } from './lib/date'
import { clearStored, useStoredState } from './lib/storage'
import { DrillView, type DrillRequest } from './features/drill/DrillView'
import { generatePlan, type DoneMap, type PlanSettings } from './features/plan/generatePlan'
import { PlanView } from './features/plan/PlanView'
import { TodayView } from './features/plan/TodayView'
import { SettingsView } from './features/settings/SettingsView'
import { AnalyticsView } from './features/analytics/AnalyticsView'
import { LessonView } from './features/lesson/LessonView'
import { confirmLeaveExam } from './features/mock/guard'
import { disconnect, startAutoSync } from './lib/sync/sync'
import { nextChangedAt, type DoneChangedAt } from './lib/sync/merge'

type Tab = 'today' | 'plan' | 'lesson' | 'drill' | 'analytics' | 'settings'

const tabs: { id: Tab; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'plan', label: '学習計画' },
  { id: 'lesson', label: '教科書' },
  { id: 'drill', label: '演習' },
  { id: 'analytics', label: '分析' },
  { id: 'settings', label: '設定' },
]

/** 初回起動時の既定: 今日から30日後のネット試験、1日2時間 */
function defaultSettings(): PlanSettings {
  const start = today()
  return { startDate: start, examDate: addDays(start, 30), minutesPerDay: 120 }
}

/** 日付が変わったら更新される「今日」（開きっぱなしのタブ対策） */
function useToday() {
  const [value, setValue] = useState(today)
  useEffect(() => {
    const refresh = () => setValue(today())
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return value
}

export default function App() {
  const [tab, setTab] = useState<Tab>('today')
  const [drill, setDrill] = useState<DrillRequest | null>(null)
  const [lesson, setLesson] = useState<string | null>(null)
  const [settings, setSettings] = useStoredState<PlanSettings>('settings', defaultSettings)
  const [done, setDone] = useStoredState<DoneMap>('done', () => ({}))
  const [, setDoneChangedAt] = useStoredState<DoneChangedAt>('doneChangedAt', () => ({}))
  const todayDate = useToday()
  useEffect(() => startAutoSync(), [])
  const plan = useMemo(() => generatePlan(settings), [settings])

  const toggle = (id: string) => {
    // 付け外しした日時をタスクごとに残し、同期のときに別の端末で付けたチェックを消さないようにする
    setDoneChangedAt((c) => ({ ...c, [id]: nextChangedAt(c) }))
    setDone((d) => {
      const next = { ...d }
      if (next[id]) delete next[id]
      else next[id] = todayDate
      return next
    })
  }
  const openDrill = (req: DrillRequest | null) => {
    setDrill(req)
    setTab('drill')
    window.scrollTo(0, 0)
  }
  const openLesson = (topicId: string | null) => {
    setLesson(topicId)
    setTab('lesson')
    window.scrollTo(0, 0)
  }

  return (
    <div className="container">
      <header>
        <h1>簿記3級 1ヶ月合格プラン</h1>
        <nav>
          {tabs.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'active' : ''}
              onClick={() => {
                if (!confirmLeaveExam()) return
                setTab(t.id)
                if (t.id === 'drill') setDrill(null)
                if (t.id === 'lesson') setLesson(null)
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'today' && (
          <TodayView
            plan={plan}
            todayDate={todayDate}
            examDate={settings.examDate}
            done={done}
            onToggle={toggle}
            onDrill={openDrill}
            onLesson={openLesson}
            onOpenPlan={() => setTab('plan')}
          />
        )}
        {tab === 'plan' && (
          <PlanView
            plan={plan}
            todayDate={todayDate}
            done={done}
            onToggle={toggle}
            onDrill={openDrill}
            onLesson={openLesson}
          />
        )}
        {tab === 'lesson' && (
          <LessonView topicId={lesson} onOpen={openLesson} onDrill={openDrill} todayDate={todayDate} />
        )}
        {tab === 'drill' && <DrillView request={drill} onRequest={setDrill} onLesson={openLesson} />}
        {tab === 'analytics' && (
          <AnalyticsView plan={plan} done={done} todayDate={todayDate} onDrill={openDrill} onLesson={openLesson} />
        )}
        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onSave={(s) => {
              if (s.startDate !== settings.startDate || s.examDate !== settings.examDate) {
                // 外したチェックも日時を残し、同期で別の端末の古いチェックが戻ってこないようにする
                setDoneChangedAt((c) => {
                  const at = nextChangedAt(c)
                  return Object.fromEntries([...Object.keys(c), ...Object.keys(done)].map((id) => [id, at]))
                })
                setDone({})
              }
              setSettings(s)
            }}
            onReset={() => {
              disconnect()
              clearStored()
              window.location.reload()
            }}
          />
        )}
      </main>
    </div>
  )
}
