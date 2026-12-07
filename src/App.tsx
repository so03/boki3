import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, today } from './lib/date'
import { APP_FONT_KEY, applyAppFont, defaultAppFont, toAppFont, type AppFont } from './lib/fonts/appFont'
import { clearStored, useStoredState } from './lib/storage'
import { DrillView, type DrillRequest } from './features/drill/DrillView'
import { clearSessions, loadMockResult, withSession } from './features/drill/session'
import { generatePlan, type DoneMap, type PlanSettings } from './features/plan/generatePlan'
import { PlanView } from './features/plan/PlanView'
import { TodayView } from './features/plan/TodayView'
import { SettingsView } from './features/settings/SettingsView'
import { AnalyticsView } from './features/analytics/AnalyticsView'
import { LessonView } from './features/lesson/LessonView'
import { confirmLeaveExam } from './features/mock/guard'
import { disconnect, startAutoSync } from './lib/sync/sync'
import { nextChangedAt, type DoneChangedAt } from './lib/sync/merge'
import { formatHash, parseHash, type Route, type Tab } from './lib/route'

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

/** 画面の場所。演習の内容（DrillRequest）は URL に出さず、履歴の state に持つ */
interface AppLocation extends Route {
  drill: DrillRequest | null
}

interface HistoryState {
  drill?: DrillRequest | null
}

function readLocation(): AppLocation {
  const route = parseHash(window.location.hash)
  const state = window.history.state as HistoryState | null
  // 模試は「戻る」やリロードで勝手に始まらないよう、採点済み（結果画面を開き直す）のときだけ履歴から復元する
  const saved = route.tab === 'drill' ? state?.drill : null
  const drill = saved && (saved.mode !== 'mock' || loadMockResult(saved.session)) ? saved : null
  return { ...route, drill }
}

const sameLocation = (a: AppLocation, b: AppLocation) =>
  formatHash(a) === formatHash(b) && JSON.stringify(a.drill) === JSON.stringify(b.drill)

/**
 * 画面の場所を URL と同期する。ブラウザの「戻る」「進む」、ブックマーク、リロードで同じ画面を開ける。
 * navId は画面を移動するたびに増える（同じ章を開き直したときのスクロールなどに使う）。
 */
function useAppLocation() {
  const [loc, setLoc] = useState(readLocation)
  const [navId, setNavId] = useState(0)
  const current = useRef(loc)

  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    // 古い URL（ハッシュなし・#sec-1 など）を正しい形にそろえる
    const initial = current.current
    window.history.replaceState({ drill: initial.drill } satisfies HistoryState, '', formatHash(initial))
    const onPop = () => {
      const next = readLocation()
      // 手入力や古いリンク（#sec-1 など）で知らない形になったら、正しい形に書き直す
      if (formatHash(next) !== window.location.hash) {
        window.history.replaceState({ drill: next.drill } satisfies HistoryState, '', formatHash(next))
      }
      if (sameLocation(next, current.current)) return
      if (!confirmLeaveExam()) {
        // 移動を取り消す（試験の画面の履歴を積み直す）
        window.history.pushState({ drill: current.current.drill } satisfies HistoryState, '', formatHash(current.current))
        return
      }
      current.current = next
      setLoc(next)
      setNavId((n) => n + 1)
    }
    // ハッシュだけが変わる移動では両方のイベントが来ることがあるが、sameLocation で2回目は無視される
    window.addEventListener('popstate', onPop)
    window.addEventListener('hashchange', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('hashchange', onPop)
    }
  }, [])

  const navigate = useCallback((next: AppLocation) => {
    const hash = formatHash(next)
    const state: HistoryState = { drill: next.drill }
    if (sameLocation(next, current.current)) window.history.replaceState(state, '', hash)
    else window.history.pushState(state, '', hash)
    current.current = next
    setLoc(next)
    setNavId((n) => n + 1)
  }, [])

  /** 履歴を積まずに URL だけ書き換える（読んでいる見出しの記録など。再描画・スクロールはしない） */
  const replace = useCallback((next: AppLocation) => {
    window.history.replaceState({ drill: next.drill } satisfies HistoryState, '', formatHash(next))
    current.current = next
  }, [])

  return { loc, navId, navigate, replace }
}

export default function App() {
  const { loc, navId, navigate, replace } = useAppLocation()
  const { tab, drill } = loc
  const [settings, setSettings] = useStoredState<PlanSettings>('settings', defaultSettings)
  const [done, setDone] = useStoredState<DoneMap>('done', () => ({}))
  const [, setDoneChangedAt] = useStoredState<DoneChangedAt>('doneChangedAt', () => ({}))
  const todayDate = useToday()
  useEffect(() => startAutoSync(), [])
  const [font] = useStoredState<AppFont>(APP_FONT_KEY, defaultAppFont)
  useEffect(() => applyAppFont(toAppFont(font)), [font])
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
  const openDrill = (req: DrillRequest | null) => navigate({ tab: 'drill', drill: req && withSession(req) })
  const openLesson = (topicId: string | null, section?: string) =>
    navigate({ tab: 'lesson', lessonId: topicId ?? undefined, section, drill: null })
  const openTab = (t: Tab) => navigate({ tab: t, drill: null })
  const readingLesson = tab === 'lesson' && !!loc.lessonId

  // 画面を移動したら先頭から表示する（教科書の章は LessonView が見出しの位置へスクロールする）
  useEffect(() => {
    if (!readingLesson) window.scrollTo(0, 0)
  }, [navId, readingLesson])

  return (
    <div className={readingLesson ? 'container wide' : 'container'}>
      <header>
        <h1>簿記3級 1ヶ月合格プラン</h1>
        <nav>
          {tabs.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'active' : ''}
              onClick={() => {
                if (!confirmLeaveExam()) return
                openTab(t.id)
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
            onOpenPlan={() => openTab('plan')}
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
          <LessonView
            topicId={loc.lessonId ?? null}
            section={loc.section}
            navId={navId}
            onOpen={openLesson}
            onReading={(section) => replace({ tab: 'lesson', lessonId: loc.lessonId, section, drill: null })}
            onDrill={openDrill}
            todayDate={todayDate}
          />
        )}
        {tab === 'drill' && <DrillView request={drill} onRequest={openDrill} onLesson={openLesson} />}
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
              clearSessions()
              window.location.reload()
            }}
          />
        )}
      </main>
    </div>
  )
}
