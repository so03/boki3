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
import { LogView } from './features/log/LogView'
import { useStudyTimer } from './features/log/useStudyTimer'
import type { Activity } from './features/log/studyLog'

const tabs: { id: Tab; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'plan', label: '学習計画' },
  { id: 'lesson', label: '教科書' },
  { id: 'drill', label: '演習' },
  { id: 'analytics', label: '分析' },
  { id: 'log', label: '日記' },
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

/** 演習を始めた画面（「中断」・解き終わりでここへ戻る） */
interface Origin {
  hash: string
  /** 第2問・第3問の問題一覧から始めたときの一覧 */
  drill: DrillRequest | null
  /** 問題一覧を開いた画面（一覧へ戻ったあと、さらにそこへ戻れるように） */
  from?: Origin
}

/** 画面の場所。演習の内容（DrillRequest）と始めた画面は URL に出さず、履歴の state に持つ */
interface AppLocation extends Route {
  drill: DrillRequest | null
  from?: Origin
}

interface HistoryState {
  drill?: DrillRequest | null
  from?: Origin
}

const stateOf = (loc: AppLocation): HistoryState => ({ drill: loc.drill, from: loc.from })

function isOrigin(v: unknown): v is Origin {
  return typeof v === 'object' && v !== null && typeof (v as Origin).hash === 'string'
}

function readLocation(): AppLocation {
  const route = parseHash(window.location.hash)
  const state = window.history.state as HistoryState | null
  // 模試は「戻る」やリロードで勝手に始まらないよう、採点済み（結果画面を開き直す）のときだけ履歴から復元する
  const saved = route.tab === 'drill' ? state?.drill : null
  const drill = saved && (saved.mode !== 'mock' || loadMockResult(saved.session)) ? saved : null
  const from = drill && isOrigin(state?.from) ? state.from : undefined
  return { ...route, drill, from }
}

const sameLocation = (a: AppLocation, b: AppLocation) =>
  formatHash(a) === formatHash(b) &&
  JSON.stringify(a.drill) === JSON.stringify(b.drill) &&
  JSON.stringify(a.from) === JSON.stringify(b.from)

/** 演習を始める画面。解いている途中・結果画面から次の演習を始めたときは、最初に始めた画面を引き継ぐ */
function originOf(loc: AppLocation): Origin {
  const inSession = loc.tab === 'drill' && loc.drill && !(loc.drill.mode === 'worksheet' && !loc.drill.id)
  if (inSession) return loc.from ?? { hash: formatHash({ tab: 'drill' }), drill: null }
  return loc.tab === 'drill' && loc.drill
    ? { hash: formatHash(loc), drill: loc.drill, from: loc.from }
    : { hash: formatHash(loc), drill: null }
}

/** 戻り先に開き直してよい演習（問題一覧だけ。模試などが勝手に始まらないように） */
const listOnly = (drill: DrillRequest | null | undefined): DrillRequest | null =>
  drill && drill.mode === 'worksheet' && !drill.id ? drill : null

/** 戻り先のボタンの文言 */
function originLabel(from: Origin | undefined): string {
  if (!from) return '演習メニューへ'
  const route = parseHash(from.hash)
  switch (route.tab) {
    case 'today':
      return '今日の画面へ戻る'
    case 'plan':
      return '学習計画へ戻る'
    case 'lesson':
      return '教科書へ戻る'
    case 'analytics':
      return '分析へ戻る'
    case 'log':
      return '日記へ戻る'
    case 'settings':
      return '設定へ戻る'
    case 'drill':
      return from.drill ? '問題一覧へ戻る' : '演習メニューへ'
  }
}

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
    window.history.replaceState(stateOf(initial), '', formatHash(initial))
    const onPop = () => {
      const next = readLocation()
      // 手入力や古いリンク（#sec-1 など）で知らない形になったら、正しい形に書き直す
      if (formatHash(next) !== window.location.hash) {
        window.history.replaceState(stateOf(next), '', formatHash(next))
      }
      if (sameLocation(next, current.current)) return
      if (!confirmLeaveExam()) {
        // 移動を取り消す（試験の画面の履歴を積み直す）
        window.history.pushState(stateOf(current.current), '', formatHash(current.current))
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
    const state = stateOf(next)
    if (sameLocation(next, current.current)) window.history.replaceState(state, '', hash)
    else window.history.pushState(state, '', hash)
    current.current = next
    setLoc(next)
    setNavId((n) => n + 1)
  }, [])

  /** 履歴を積まずに URL だけ書き換える（読んでいる見出しの記録など。再描画・スクロールはしない） */
  const replace = useCallback((next: AppLocation) => {
    window.history.replaceState(stateOf(next), '', formatHash(next))
    current.current = next
  }, [])

  return { loc, navId, navigate, replace, current }
}

/** いま開いている画面で記録する学習の種類（学習していない画面では null） */
function activityOf(loc: AppLocation): Activity | null {
  if (loc.tab === 'lesson') return 'lesson'
  if (loc.tab !== 'drill' || !loc.drill) return null
  switch (loc.drill.mode) {
    case 'mock':
      return 'mock'
    case 'worksheet':
      return loc.drill.id ? 'worksheet' : null
    default:
      return 'journal'
  }
}

export default function App() {
  const { loc, navId, navigate, replace, current } = useAppLocation()
  const { tab, drill } = loc
  const [settings, setSettings] = useStoredState<PlanSettings>('settings', defaultSettings)
  const [done, setDone] = useStoredState<DoneMap>('done', () => ({}))
  const [, setDoneChangedAt] = useStoredState<DoneChangedAt>('doneChangedAt', () => ({}))
  const todayDate = useToday()
  useEffect(() => startAutoSync(), [])
  const [font] = useStoredState<AppFont>(APP_FONT_KEY, defaultAppFont)
  useEffect(() => applyAppFont(toAppFont(font)), [font])
  const plan = useMemo(() => generatePlan(settings), [settings])
  useStudyTimer(activityOf(loc))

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
  // 計画のタスクから始めた演習を最後まで解いたら、そのタスクを完了にする（完了済みなら何もしない・外さない）。
  // 完了にしたら true。計画を作り直してタスクが変わっていたら何もしない
  const completeTask = ({ id, title }: { id: string; title: string }): boolean => {
    if (done[id] || !plan.some((d) => d.tasks.some((t) => t.id === id && t.title === title))) return false
    setDoneChangedAt((c) => ({ ...c, [id]: nextChangedAt(c) }))
    setDone((d) => (d[id] ? d : { ...d, [id]: todayDate }))
    return true
  }
  // 演習は始めた画面を覚えておき、「中断」・解き終わりでそこへ戻る
  const openDrill = (req: DrillRequest | null) =>
    navigate(req ? { tab: 'drill', drill: withSession(req), from: originOf(current.current) } : { tab: 'drill', drill: null })
  const exitDrill = () => {
    const from = current.current.from
    if (!from) return navigate({ tab: 'drill', drill: null })
    const route = parseHash(from.hash)
    const drill = route.tab === 'drill' ? listOnly(from.drill) : null
    navigate({ ...route, drill, from: drill ? from.from : undefined })
  }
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
        {tab === 'drill' && (
          <DrillView
            request={drill}
            onRequest={openDrill}
            onExit={exitDrill}
            exitLabel={originLabel(loc.from)}
            onLesson={openLesson}
            onCompleteTask={completeTask}
          />
        )}
        {tab === 'analytics' && (
          <AnalyticsView plan={plan} done={done} todayDate={todayDate} onDrill={openDrill} onLesson={openLesson} />
        )}
        {tab === 'log' && <LogView settings={settings} todayDate={todayDate} />}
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
