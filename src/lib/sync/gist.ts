/** GitHub Gist を同期先として使う（静的ホスティングのままサーバー不要で動く） */

export const GIST_FILE = 'boki3-sync.json'
const GIST_DESCRIPTION = '簿記3級アプリの学習記録（同期用）'
const API = 'https://api.github.com'

export class GistError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

/** 回数制限（短時間に送りすぎたときの二次制限を含む）による拒否か */
async function isRateLimited(res: Response): Promise<boolean> {
  if (res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')) return true
  try {
    const body = (await res.clone().json()) as { message?: unknown }
    return typeof body.message === 'string' && /rate limit/i.test(body.message)
  } catch {
    return false
  }
}

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(API + path, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new GistError('通信できませんでした。ネットワーク接続を確認してください。')
  }
  if (!res.ok) {
    if (res.status === 401) throw new GistError('トークンが無効か期限切れです。新しいトークンで接続し直してください。', 401)
    if ((res.status === 403 || res.status === 429) && (await isRateLimited(res)))
      throw new GistError('GitHubへのアクセスが一時的に制限されています。しばらくしてから同期してください。', res.status)
    if (res.status === 404 && path.startsWith('/gists/'))
      throw new GistError('同期先のGistが見つかりません。同期を解除してから接続し直してください。', 404)
    if (res.status === 403 || res.status === 404)
      throw new GistError('Gistにアクセスできません。トークンに「gist」の権限があるか確認してください。', res.status)
    throw new GistError(`GitHubとの通信でエラーが発生しました（${res.status}）`, res.status)
  }
  return (await res.json()) as T
}

interface GistFile {
  content?: string
  truncated?: boolean
  raw_url?: string
}
interface Gist {
  id: string
  created_at: string
  files: Record<string, GistFile>
}

/** 自分のGistから同期用ファイルを含むものを探す。複数あれば最も古いものを使う（どの端末でも同じものを選ぶため）。 */
export async function findSyncGist(token: string): Promise<string | null> {
  let found: Gist | null = null
  for (let page = 1; ; page++) {
    const list = await call<Gist[]>(token, `/gists?per_page=100&page=${page}`)
    for (const g of list) if (GIST_FILE in g.files && (!found || g.created_at < found.created_at)) found = g
    if (list.length < 100) return found?.id ?? null
  }
}

export async function createSyncGist(token: string, content: string): Promise<string> {
  const g = await call<Gist>(token, '/gists', {
    method: 'POST',
    body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files: { [GIST_FILE]: { content } } }),
  })
  return g.id
}

export async function readSyncGist(token: string, id: string): Promise<string | null> {
  const g = await call<Gist>(token, `/gists/${id}`)
  const f = g.files[GIST_FILE]
  if (!f) return null
  if (f.truncated && f.raw_url) {
    // 1MBを超えると content が切り詰められるので raw から読む（秘密Gistの raw URL は推測不能なトークン付き）
    const res = await fetch(f.raw_url, { cache: 'no-store' })
    if (!res.ok) throw new GistError(`同期データを読み込めませんでした（${res.status}）`, res.status)
    return res.text()
  }
  return f.content ?? null
}

export async function writeSyncGist(token: string, id: string, content: string): Promise<void> {
  await call<Gist>(token, `/gists/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ files: { [GIST_FILE]: { content } } }),
  })
}
