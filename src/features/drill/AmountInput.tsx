import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatAmountInput, insertAtSelection, readAmountJa } from '../../lib/journal'

/** 入力補助のボタン。0の数を打ち間違えないよう、まとめて入れる */
const ZERO_KEYS = ['00', '000'] as const

/** 入力補助の高さ（index.css の .amount-keys と合わせる）と入力欄との間隔 */
const KEYS_HEIGHT = 40
const GAP = 4

interface KeysPos {
  top: number
  right: number
}

/**
 * 金額の入力欄。数字キーボードを出し、入力を終えたら桁区切り（50,000）で表示し直す。
 * 入力中は整形しないので、カーソル位置が飛ばない。
 *
 * 入力中は欄のすぐ下に「00」「000」ボタンと金額の読み（5万円など）を出し、
 * 0の数を数えずに入力・確認できるようにする。PC では k キーでも「000」を入れられる。
 */
export function AmountInput({
  label,
  value,
  onChange,
  disabled = false,
  className = 'amount',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [pos, setPos] = useState<KeysPos | null>(null)
  // 差し込み後に戻すカーソル位置（value の反映後に設定する）
  const pendingCaret = useRef<number | null>(null)
  const open = focused && !disabled

  useLayoutEffect(() => {
    const el = inputRef.current
    if (pendingCaret.current == null || !el) return
    el.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  // 補助ボタンは画面に固定して出す（表の横スクロール枠で切れないように）。
  // スクロールやキーボードの開閉で入力欄が動いたら追いかける。
  useEffect(() => {
    if (!open) return
    const place = () => {
      const el = inputRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const vv = window.visualViewport
      const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
      // 下に入らない（キーボードに隠れる）ときは上に出す
      const below = r.bottom + GAP
      const top = below + KEYS_HEIGHT > viewBottom ? r.top - GAP - KEYS_HEIGHT : below
      const right = Math.max(GAP, document.documentElement.clientWidth - r.right)
      setPos((p) => (p && p.top === top && p.right === right ? p : { top, right }))
    }
    place()
    window.addEventListener('scroll', place, { capture: true, passive: true })
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    window.visualViewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('scroll', place, { capture: true })
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('scroll', place)
    }
  }, [open])

  const insert = (text: string) => {
    const el = inputRef.current
    if (!el) return
    const next = insertAtSelection(el.value, text, el.selectionStart, el.selectionEnd)
    pendingCaret.current = next.caret
    onChange(next.value)
  }

  const reading = open ? readAmountJa(value) : null

  return (
    <>
      <input
        ref={inputRef}
        aria-label={label}
        inputMode="numeric"
        autoComplete="off"
        className={className}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onKeyDown={(e) => {
          // PC: k（キロ）で 000 を入れる
          if ((e.key === 'k' || e.key === 'K') && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault()
            insert('000')
          }
        }}
        onBlur={(e) => {
          setFocused(false)
          const formatted = formatAmountInput(e.target.value)
          if (formatted !== e.target.value) onChange(formatted)
        }}
      />
      {open &&
        pos &&
        createPortal(
          <div
            className="amount-keys"
            role="group"
            aria-label={`${label}の入力補助`}
            style={{ top: pos.top, right: pos.right }}
            // 押しても入力欄からフォーカスを外さない（キーボードを閉じない）
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="amount-reading" aria-live="polite">
              {reading ?? ''}
            </span>
            {ZERO_KEYS.map((k) => (
              <button key={k} type="button" tabIndex={-1} aria-label={`${k}を入れる`} onClick={() => insert(k)}>
                {k}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
