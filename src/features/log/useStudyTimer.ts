import { useEffect } from 'react'
import { logSeconds, type Activity } from './studyLog'

/** 操作がこれだけ続かなければ、離席したとみなして数えない */
const IDLE_MS: Record<Activity, number> = {
  lesson: 5 * 60_000,
  journal: 5 * 60_000,
  worksheet: 8 * 60_000,
  // 模擬試験は問題を読んで考えている時間が長いので長めにする
  mock: 15 * 60_000,
}
const TICK_MS = 15_000
/** 保存の間隔。保存のたびに同期が走るので、こまめにしすぎない */
const FLUSH_MS = 2 * 60_000

const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'input'] as const

/**
 * 画面を開いて操作している間の時間を、学習の種類ごとに自動で記録する。
 * 画面が隠れている間と、しばらく操作がない間は数えない。activity が null の画面では数えない。
 */
export function useStudyTimer(activity: Activity | null): void {
  useEffect(() => {
    if (!activity) return
    let lastInput = Date.now()
    let lastTick = Date.now()
    let pending = 0
    let lastFlush = Date.now()
    // 直前の区間のあいだ見えていたか（隠れた瞬間の flush では、隠れる前の区間を数えるため）
    let wasVisible = document.visibilityState === 'visible'

    const visible = () => document.visibilityState === 'visible'
    const tick = () => {
      const now = Date.now()
      // 端末のスリープなどでタイマーが止まっていた分は数えない（1回の間隔の分まで）
      const elapsed = Math.min(now - lastTick, TICK_MS * 2)
      lastTick = now
      if (wasVisible && now - lastInput <= IDLE_MS[activity]) pending += elapsed
      wasVisible = visible()
    }
    const flush = () => {
      tick()
      lastFlush = Date.now()
      if (pending >= 1000) logSeconds(activity, pending / 1000)
      pending = 0
    }
    const onInput = () => {
      const now = Date.now()
      // 離席から戻ったときは、離れていた間を数えない
      if (now - lastInput > IDLE_MS[activity]) {
        tick()
        lastTick = now
      }
      lastInput = now
    }
    const onVisibility = () => {
      if (visible()) {
        lastTick = Date.now()
        lastInput = Date.now()
        wasVisible = true
      } else flush()
    }
    const timer = window.setInterval(() => {
      tick()
      if (Date.now() - lastFlush >= FLUSH_MS) flush()
    }, TICK_MS)
    for (const e of INPUT_EVENTS) window.addEventListener(e, onInput, { passive: true, capture: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      window.clearInterval(timer)
      for (const e of INPUT_EVENTS) window.removeEventListener(e, onInput, { capture: true })
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [activity])
}
