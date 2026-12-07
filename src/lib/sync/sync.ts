import { useSyncExternalStore } from 'react'
import { applySynced, loadStored, loadUpdatedAt, onStoredChange, peekStored, saveStored } from '../storage'
import { createSyncGist, findSyncGist, GistError, readSyncGist, writeSyncGist } from './gist'
import { emptySnapshot, mergeSnapshots, parseSnapshot, stableStringify, SYNC_KEYS, type Snapshot } from './merge'

/** この端末だけに保存する接続情報（同期はしない） */
interface SyncConfig {
  token: string
  gistId: string
}
const CONFIG_KEY = 'syncConfig'

export interface SyncStatus {
  connected: boolean
  syncing: boolean
  lastSyncedAt?: string
  error?: string
}

let status: SyncStatus = { connected: loadConfig() !== null, syncing: false }
const statusListeners = new Set<() => void>()

function setStatus(next: Partial<SyncStatus>) {
  status = { ...status, ...next }
  statusListeners.forEach((l) => l())
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l)
      return () => statusListeners.delete(l)
    },
    () => status,
  )
}

function loadConfig(): SyncConfig | null {
  const c = loadStored<SyncConfig | null>(CONFIG_KEY, null)
  return c && c.token && c.gistId ? c : null
}

/** この端末の学習データ */
export function localSnapshot(): Snapshot {
  const snap = emptySnapshot()
  const updated = loadUpdatedAt()
  for (const key of SYNC_KEYS) {
    const v = peekStored(key)
    if (v !== undefined) snap.data[key] = v
    if (updated[key]) snap.updatedAt[key] = updated[key]
  }
  return snap
}

function applyLocal(local: Snapshot, merged: Snapshot) {
  for (const key of SYNC_KEYS) {
    const v = merged.data[key]
    if (v === undefined) continue
    if (stableStringify(v) !== stableStringify(local.data[key]) || merged.updatedAt[key] !== local.updatedAt[key])
      applySynced(key, v, merged.updatedAt[key])
  }
}

/** 接続・解除・データ削除のたびに増やし、実行中の同期が古い接続のまま結果を反映しないようにする */
let generation = 0

/**
 * 使っている同期用Gistが最も古いものかを、起動時とその後ときどき確かめる。
 * 2台で同時に接続すると Gist が2つできることがあり、作成直後は一覧に出ないこともあるので、
 * 接続時だけでなく後からも確かめて、どの端末も最も古い方に揃える（開いたままの端末も含めて）。
 */
const GIST_CHECK_INTERVAL_MS = 30 * 60 * 1000
let gistCheckedAt = 0

let running: Promise<void> | null = null
let again = false

/** 同期先と合わせる。実行中に呼ばれたら、終わったあとにもう一度実行する。 */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function syncOnce() {
  let config = loadConfig()
  if (!config) return
  const gen = generation
  const stale = () => gen !== generation
  setStatus({ syncing: true })
  try {
    if (Date.now() - gistCheckedAt > GIST_CHECK_INTERVAL_MS) {
      gistCheckedAt = Date.now()
      // 一覧を読めなくても、いま使っている Gist での同期は続ける（次の確認は間隔をあけてから）
      const oldest = await findSyncGist(config.token).catch(() => null)
      if (stale()) return
      if (oldest && oldest !== config.gistId) {
        // 別の端末が先に作った Gist に乗り換える。この端末のデータは下の同期でそちらに合わせられる
        config = { ...config, gistId: oldest }
        saveStored<SyncConfig>(CONFIG_KEY, config)
      }
    }
    const text = await readSyncGist(config.token, config.gistId)
    if (stale()) return
    const remote = text ? parseSnapshot(text) : emptySnapshot()
    // 通信中の変更も取りこぼさないよう、ローカルは通信後に読む
    const local = localSnapshot()
    const merged = mergeSnapshots(local, remote)
    applyLocal(local, merged)
    if (stableStringify(merged) !== stableStringify(remote))
      await writeSyncGist(config.token, config.gistId, JSON.stringify(merged))
    if (stale()) return
    setStatus({ syncing: false, lastSyncedAt: new Date().toISOString(), error: undefined })
  } catch (e) {
    if (stale()) return
    setStatus({ syncing: false, error: e instanceof Error ? e.message : String(e) })
  }
}

/**
 * トークンで接続する。同期用Gistが既にあれば（他の端末で接続済みなら）それを使い、なければ作る。
 * 既存の学習データは同期先のデータと合わせられ、どちらも失われない。
 */
export async function connect(token: string): Promise<void> {
  token = token.trim()
  if (!token) throw new GistError('トークンを入力してください。')
  let gistId = await findSyncGist(token)
  if (!gistId) {
    // 最初の端末: 変更日時が記録されていない既存データも「今」の日付で登録し、後から接続した端末の初期値に上書きされないようにする
    const snap = localSnapshot()
    const now = new Date().toISOString()
    for (const key of SYNC_KEYS) if (snap.data[key] !== undefined) snap.updatedAt[key] ??= now
    const created = await createSyncGist(token, JSON.stringify(snap))
    // 別の端末と同時に接続して Gist が2つできた場合も、どの端末も最も古い方を使う
    gistId = (await findSyncGist(token)) ?? created
  }
  generation++
  gistCheckedAt = Date.now()
  saveStored<SyncConfig>(CONFIG_KEY, { token, gistId })
  setStatus({ connected: true, error: undefined })
  await syncNow()
}

export function disconnect(): void {
  generation++
  gistCheckedAt = 0
  saveStored(CONFIG_KEY, null)
  setStatus({ connected: false, syncing: false, lastSyncedAt: undefined, error: undefined })
}

const DEBOUNCE_MS = 3000

/** 起動時・画面に戻ったとき・学習データが変わったとき（少し待ってから）に自動で同期する */
export function startAutoSync(): () => void {
  let timer: number | undefined
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      timer = undefined
      void syncNow()
    }, DEBOUNCE_MS)
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow()
    else if (timer !== undefined) {
      // 画面を離れるときは待たずに送る
      window.clearTimeout(timer)
      timer = undefined
      void syncNow()
    }
  }
  const offChange = onStoredChange((key) => {
    if ((SYNC_KEYS as readonly string[]).includes(key) && loadConfig()) schedule()
  })
  document.addEventListener('visibilitychange', onVisible)
  void syncNow()
  return () => {
    offChange()
    document.removeEventListener('visibilitychange', onVisible)
    window.clearTimeout(timer)
  }
}
