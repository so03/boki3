/**
 * 画面の場所を URL のハッシュ（#/lesson/cash など）で表す。
 * GitHub Pages ではサーバー側で別パスを index.html に振り向けられないため、ハッシュを使う。
 */

export const TABS = ['today', 'plan', 'lesson', 'drill', 'analytics', 'log', 'settings'] as const
export type Tab = (typeof TABS)[number]

export interface Route {
  tab: Tab
  /** 教科書で開いている論点。なければ目次 */
  lessonId?: string
  /** 教科書の章内の見出し（'0', '1', … の本文の節、または 'summary' / 'checks'） */
  section?: string
}

const isTab = (s: string): s is Tab => (TABS as readonly string[]).includes(s)

/** ハッシュ（先頭の # はあってもなくてもよい）を画面の場所に直す。知らない形は「今日」にする */
export function parseHash(hash: string): Route {
  const parts = hash
    .replace(/^#/, '')
    .split('/')
    .filter((p) => p !== '')
    .map((p) => {
      try {
        return decodeURIComponent(p)
      } catch {
        return p
      }
    })
  const [tab, id, section] = parts
  if (!tab || !isTab(tab)) return { tab: 'today' }
  if (tab !== 'lesson' || !id) return { tab }
  return section ? { tab, lessonId: id, section } : { tab, lessonId: id }
}

export function formatHash(route: Route): string {
  const parts: string[] = [route.tab]
  if (route.tab === 'lesson' && route.lessonId) {
    parts.push(route.lessonId)
    if (route.section) parts.push(route.section)
  }
  return '#/' + parts.map(encodeURIComponent).join('/')
}
