import { useSyncExternalStore } from 'react'

/** index.css のスマホ向けの指定と同じ幅 */
const QUERY = '(max-width: 640px)'

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** スマホの幅で表示しているか（画面の回転などで幅が変わったら追従する） */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches)
}
