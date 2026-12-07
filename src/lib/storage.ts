import { useCallback, useSyncExternalStore } from 'react'

const PREFIX = 'boki3:v1:'

export function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function saveStored<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // 容量超過・プライベートモードなどでは保存をあきらめる
  }
}

export function clearStored(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(PREFIX)) localStorage.removeItem(key)
  }
  cache.clear()
  listeners.forEach((set) => set.forEach((l) => l()))
}

// 同じキーを複数のコンポーネントで使っても同じ値を共有するためのメモリ上のキャッシュ
const cache = new Map<string, unknown>()
const listeners = new Map<string, Set<() => void>>()

function read<T>(key: string, initial: () => T): T {
  if (!cache.has(key)) {
    const stored = loadStored<T | undefined>(key, undefined)
    const v = stored !== undefined ? stored : initial()
    if (stored === undefined) saveStored(key, v)
    cache.set(key, v)
  }
  return cache.get(key) as T
}

function write<T>(key: string, value: T): void {
  cache.set(key, value)
  saveStored(key, value)
  listeners.get(key)?.forEach((l) => l())
}

/** localStorage に保存される state。同じキーを使うコンポーネント間で共有される。保存値がなければ initial() を保存する。 */
export function useStoredState<T>(key: string, initial: () => T) {
  const subscribe = useCallback(
    (l: () => void) => {
      if (!listeners.has(key)) listeners.set(key, new Set())
      listeners.get(key)!.add(l)
      return () => listeners.get(key)!.delete(l)
    },
    [key],
  )
  const value = useSyncExternalStore(subscribe, () => read(key, initial))
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = read(key, initial)
      write(key, typeof next === 'function' ? (next as (p: T) => T)(prev) : next)
    },
    [key, initial],
  )
  return [value, set] as const
}
