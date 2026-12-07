import { useEffect, useRef, useState } from 'react'

/** 古いブラウザや http で Clipboard API が使えないときの代わり */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  // iOS で画面がずれたりキーボードが出たりしないよう、画面外に置く
  ta.style.position = 'fixed'
  ta.style.top = '0'
  ta.style.left = '-9999px'
  ta.style.fontSize = '16px'
  document.body.appendChild(ta)
  ta.select()
  ta.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(ta)
  return ok
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 権限がないときなどは下の方法を試す
  }
  return legacyCopy(text)
}

/**
 * 問題と解答をテキストでコピーするボタン。AI に解説を頼むときに貼り付けて使う。
 * コピーできなかったときは、テキストを表示して手で選んでコピーできるようにする。
 */
export function CopyButton({
  getText,
  label = '問題と解答をコピー',
  hint = 'AIに解説を頼むときに貼り付けて使えます',
}: {
  getText: () => string
  label?: string
  hint?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [fallback, setFallback] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <div className="copy-box">
      <button
        type="button"
        className="copy-btn"
        onClick={async () => {
          const text = getText()
          const ok = await copyText(text)
          window.clearTimeout(timer.current)
          if (ok) {
            setState('copied')
            setFallback('')
            timer.current = window.setTimeout(() => setState('idle'), 2000)
          } else {
            setState('failed')
            setFallback(text)
          }
        }}
      >
        {state === 'copied' ? '✓ コピーしました' : `📋 ${label}`}
      </button>
      {state === 'idle' && <span className="muted small">{hint}</span>}
      {state === 'failed' && (
        <div className="copy-fallback">
          <p className="small">自動でコピーできませんでした。下の文章を長押し（またはすべて選択）してコピーしてください。</p>
          <textarea readOnly value={fallback} rows={8} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </div>
  )
}
