import { useState } from 'react'
import { connect, disconnect, syncNow, useSyncStatus } from '../../lib/sync/sync'

/** スコープ gist だけを付けたトークンの作成画面（classic token） */
const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=boki3-sync'

function formatTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function SyncSection() {
  const status = useSyncStatus()
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  if (status.connected) {
    return (
      <section>
        <h3>端末間の同期</h3>
        <p className="small">
          {status.syncing
            ? '同期中…'
            : status.lastSyncedAt
              ? `同期済み（${formatTime(status.lastSyncedAt)}）`
              : '同期の準備ができています'}
        </p>
        {status.error && <p className="error small">{status.error}</p>}
        <p className="muted small">
          演習記録・模試の結果・計画のチェック・設定を、起動時と変更のたびに自動で同期します。
        </p>
        <div>
          <button onClick={() => void syncNow()} disabled={status.syncing}>
            今すぐ同期
          </button>{' '}
          <button
            onClick={() => {
              if (window.confirm('この端末の同期を解除します（データはこの端末とGistの両方に残ります）。よろしいですか？'))
                disconnect()
            }}
          >
            同期を解除
          </button>
        </div>
      </section>
    )
  }

  return (
    <section>
      <h3>端末間の同期</h3>
      <p className="muted small">
        GitHubの非公開Gistに学習記録を保存して、PCとスマホで同じ記録を使えるようにします。各端末で一度だけ次の手順を行ってください。
      </p>
      <ol className="small">
        <li>
          <a href={TOKEN_URL} target="_blank" rel="noreferrer">
            GitHubのトークン作成画面
          </a>
          を開き、「gist」にだけチェックが入った状態で「Generate token」を押す
        </li>
        <li>表示されたトークン（ghp_…）をコピーして下に貼り付け、「接続」を押す</li>
      </ol>
      <form
        className="settings"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(undefined)
          try {
            await connect(token)
            setToken('')
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          GitHubトークン
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="ghp_..."
          />
        </label>
        {error && <p className="error small">{error}</p>}
        <button className="primary" type="submit" disabled={busy || !token.trim()}>
          {busy ? '接続中…' : '接続'}
        </button>
      </form>
      <p className="muted small">
        この端末の記録は消えず、同期先の記録と合わせられます。トークンはこの端末のブラウザ内にだけ保存されます。
      </p>
    </section>
  )
}
