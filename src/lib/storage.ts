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

/** 各キーを最後にこの端末で変更した日時（ISO）。同期のときの「新しい方を採用」に使う。 */
const UPDATED_KEY = '_updatedAt'

export function loadUpdatedAt(): Record<string, string> {
  return loadStored<Record<string, string>>(UPDATED_KEY, {})
}

function touch(key: string, at: string): void {
  saveStored(UPDATED_KEY, { ...loadUpdatedAt(), [key]: at })
}

/** 学習データが変更されたときに呼ばれる（同期の自動実行に使う） */
const changeListeners = new Set<(key: string) => void>()

export function onStoredChange(l: (key: string) => void): () => void {
  changeListeners.add(l)
  return () => changeListeners.delete(l)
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
  touch(key, new Date().toISOString())
  listeners.get(key)?.forEach((l) => l())
  changeListeners.forEach((l) => l(key))
}

/**
 * 画面を通さずに保存値を書き換える（学習時間の記録など）。
 * 同じブラウザの別のタブが書き足した分を消さないよう、メモリ上の値ではなく保存されている値を読んでから書き換える。
 */
export function updateStored<T>(key: string, fallback: T, fn: (prev: T) => T): void {
  const stored = loadStored<T | undefined>(key, undefined)
  const prev = stored !== undefined ? stored : cache.has(key) ? (cache.get(key) as T) : fallback
  write(key, fn(prev))
}

/** 同じブラウザの別のタブが書き換えたら、メモリ上の値も読み直すキー */
const sharedKeys = new Set<string>()

/**
 * key を別のタブと共有する。別のタブが書き足した分を、このタブの古い値で同期・上書きして消さないように、
 * 書き換えられたらメモリ上の値を読み直して画面にも反映する。
 */
export function shareAcrossTabs(key: string): void {
  if (sharedKeys.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (!e.key?.startsWith(PREFIX)) return
      const k = e.key.slice(PREFIX.length)
      if (!sharedKeys.has(k) || !cache.has(k)) return
      cache.set(k, loadStored<unknown>(k, undefined))
      listeners.get(k)?.forEach((l) => l())
    })
  }
  sharedKeys.add(key)
}

/** 保存値を読む（未保存なら undefined）。画面で使用中ならその値を返す。 */
export function peekStored(key: string): unknown {
  // 別のタブと共有するキーは、保存されている最新の値を使う
  if (sharedKeys.has(key)) {
    const stored = loadStored<unknown>(key, undefined)
    if (stored !== undefined) return stored
  }
  return cache.has(key) ? cache.get(key) : loadStored<unknown>(key, undefined)
}

/** 同期で受け取った値を反映する。変更日時は同期元のものを引き継ぎ、変更通知（自動同期）は出さない。 */
export function applySynced(key: string, value: unknown, updatedAt: string | undefined): void {
  cache.set(key, value)
  saveStored(key, value)
  if (updatedAt) touch(key, updatedAt)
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

const DEVICE_KEY = 'deviceId'

/**
 * この端末の識別子（同期しない）。演習の解答回数を端末ごとに数え、同期のときに両端末の回数を足し合わせるのに使う。
 * データを削除すると作り直される。
 */
let memoDeviceId: string | null = null

export function deviceId(): string {
  // 保存できない環境でも、開いている間は同じIDを使う（解答のたびに別の端末として数えない）
  let id = loadStored<string | null>(DEVICE_KEY, null) ?? memoDeviceId
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    saveStored(DEVICE_KEY, id)
  }
  memoDeviceId = id
  return id
}
