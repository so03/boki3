import { useCallback, useState } from 'react'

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
}

/** localStorage に保存される state。初回は initial() を保存する。 */
export function useStoredState<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() => {
    const stored = loadStored<T | undefined>(key, undefined)
    if (stored !== undefined) return stored
    const v = initial()
    saveStored(key, v)
    return v
  })
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        saveStored(key, v)
        return v
      })
    },
    [key],
  )
  return [value, set] as const
}
