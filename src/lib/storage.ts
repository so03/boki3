import { useCallback, useRef, useSyncExternalStore } from 'react'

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

/** localStorage に保存される state。同じキーを使うコンポーネント間で共有される。初回は initial() を保存する。 */
export function useStoredState<T>(key: string, initial: () => T) {
  // initial は初回の既定値にしか使わないので、最初に渡されたものを固定する
  const initialRef = useRef(initial)
  const subscribe = useCallback(
    (l: () => void) => {
      if (!listeners.has(key)) listeners.set(key, new Set())
      listeners.get(key)!.add(l)
      return () => listeners.get(key)!.delete(l)
    },
    [key],
  )
  const value = useSyncExternalStore(subscribe, () => read(key, initialRef.current))
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = read(key, initialRef.current)
      write(key, typeof next === 'function' ? (next as (p: T) => T)(prev) : next)
    },
    [key],
  )
  return [value, set] as const
}
