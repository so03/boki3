import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { deleteBackward, formatAmountInput, insertAtSelection, readAmountJa, toggleDeduction } from '../../lib/journal'
import { AmountKeypad, type KeypadKey } from './AmountKeypad'

/** 指で操作する端末（スマホ・タブレット）か。そうなら OS のキーボードの代わりにアプリのテンキーを出す */
const COARSE = '(pointer: coarse)'
function subscribeCoarse(cb: () => void) {
  const mq = window.matchMedia(COARSE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const isCoarse = () => window.matchMedia(COARSE).matches

/** 同じ画面で次にある、入力できる金額欄 */
function nextAmountInput(from: HTMLInputElement): HTMLInputElement | null {
  // 無効な欄・表示されていない欄（閉じた details など）は飛ばす
  const all = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-amount]')).filter(
    (el) => el === from || (!el.disabled && el.getClientRects().length > 0),
  )
  const i = all.indexOf(from)
  return i >= 0 ? (all[i + 1] ?? null) : null
}

/** 入力補助のボタン。0の数を打ち間違えないよう、まとめて入れる */
const ZERO_KEYS = ['00', '000'] as const

/** 入力補助の高さ（index.css の .amount-keys と合わせる）と入力欄との間隔 */
const KEYS_HEIGHT = 40
const GAP = 4

interface KeysPos {
  top: number
  left: number
}

/**
 * 入力補助を置く位置。次の行の入力欄を隠さないよう、同じ行の入力欄の左（科目欄の上）に出す。
 * 左に入りきらないときだけ入力欄の下（下がキーボードで隠れるなら上）に出す。
 */
function placeKeys(input: HTMLElement, keys: HTMLElement): KeysPos {
  const r = input.getBoundingClientRect()
  const w = keys.offsetWidth
  const vv = window.visualViewport
  const viewTop = vv ? vv.offsetTop : 0
  const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const clampTop = (t: number) => Math.max(viewTop + GAP, Math.min(t, viewBottom - GAP - KEYS_HEIGHT))
  const leftSide = r.left - GAP - w
  if (leftSide >= GAP) return { top: clampTop(r.top + r.height / 2 - KEYS_HEIGHT / 2), left: leftSide }
  const below = r.bottom + GAP
  const top = below + KEYS_HEIGHT > viewBottom ? r.top - GAP - KEYS_HEIGHT : below
  const maxLeft = document.documentElement.clientWidth - GAP - w
  return { top: clampTop(top), left: Math.max(GAP, Math.min(r.right - w, maxLeft)) }
}

/**
 * 金額の入力欄。数字キーボードを出し、入力を終えたら桁区切り（50,000）で表示し直す。
 * 入力中は整形しないので、カーソル位置が飛ばない。
 *
 * 入力中は金額の読み（5万円など）と「00」「000」ボタンを出し、0の数を数えずに入力・確認できるようにする。
 * - スマホ・タブレット：OS のキーボードは出さず、画面下にアプリのテンキー（AmountKeypad）を出す
 * - PC：欄の横に「00」「000」ボタンを出す。k キーでも「000」を入れられる
 */
export function AmountInput({
  label,
  value,
  onChange,
  disabled = false,
  deduction = false,
  className = 'amount',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  /** 控除額の欄（△を入れられる） */
  deduction?: boolean
  className?: string
}) {
  const touch = useSyncExternalStore(subscribeCoarse, isCoarse, () => false)
  const [hasNext, setHasNext] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const keysRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [pos, setPos] = useState<KeysPos | null>(null)
  // 差し込み後に戻すカーソル位置（value の反映後に設定する）
  const pendingCaret = useRef<number | null>(null)
  // フォーカス中に無効になっても blur が来ないブラウザがあるので、ここで閉じる
  if (disabled && focused) setFocused(false)
  const open = focused && !disabled
  // PC 用の横の補助ボタン
  const popover = open && !touch

  useLayoutEffect(() => {
    const el = inputRef.current
    if (pendingCaret.current == null || !el) return
    el.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  const place = useCallback(() => {
    const input = inputRef.current
    const keys = keysRef.current
    if (!input || !keys) return
    const next = placeKeys(input, keys)
    setPos((p) => (p && p.top === next.top && p.left === next.left ? p : next))
  }, [])

  // 開いたときと、読みが変わって幅が変わったときに置き直す。
  // 描画前に測って置き直すので、前回の位置が一瞬見えることはない
  useLayoutEffect(() => {
    if (popover) place()
  }, [popover, value, place])

  // 補助は画面に固定して出す（表の横スクロール枠で切れないように）。
  // スクロールやキーボードの開閉で入力欄が動いたら追いかける。
  useEffect(() => {
    if (!popover) return
    const onMove = place
    window.addEventListener('scroll', onMove, { capture: true, passive: true })
    window.addEventListener('resize', onMove)
    window.visualViewport?.addEventListener('resize', onMove)
    window.visualViewport?.addEventListener('scroll', onMove)
    return () => {
      window.removeEventListener('scroll', onMove, { capture: true })
      window.removeEventListener('resize', onMove)
      window.visualViewport?.removeEventListener('resize', onMove)
      window.visualViewport?.removeEventListener('scroll', onMove)
    }
  }, [popover, place])

  // スマホ：テンキーと入力欄以外（ボタンなども含む）をタップしたら入力を終える（iOS はタップだけでは blur しないことがある）。
  // スクロールのために指を動かしたときは閉じない。他の入力欄・プルダウンはそのままフォーカスが移るので任せる
  useEffect(() => {
    if (!open || !touch) return
    let start: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      const t = e.target
      const inside = t instanceof Element && (t === inputRef.current || t.closest('.amount-keypad'))
      const focusable = t instanceof Element && t.closest('input, select, textarea')
      start = inside || focusable ? null : { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10) inputRef.current?.blur()
      start = null
    }
    const onCancel = () => {
      start = null
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('pointerup', onUp, true)
    document.addEventListener('pointercancel', onCancel, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('pointerup', onUp, true)
      document.removeEventListener('pointercancel', onCancel, true)
    }
  }, [open, touch])

  const insert = (text: string) => {
    const el = inputRef.current
    if (!el) return
    const next = insertAtSelection(el.value, text, el.selectionStart, el.selectionEnd)
    pendingCaret.current = next.caret
    onChange(next.value)
  }

  const onKey = (k: KeypadKey) => {
    const el = inputRef.current
    if (!el) return
    switch (k.kind) {
      case 'text':
        return insert(k.text)
      case 'backspace': {
        const next = deleteBackward(el.value, el.selectionStart, el.selectionEnd)
        pendingCaret.current = next.caret
        return onChange(next.value)
      }
      case 'clear':
        return onChange('')
      case 'sign': {
        const next = toggleDeduction(el.value)
        pendingCaret.current = next.length
        return onChange(next)
      }
      case 'next': {
        // 開いた後に欄が増減していることもあるので、押したときに探し直す
        nextAmountInput(el)?.focus()
        if (document.activeElement === el) el.blur()
        return
      }
      case 'done':
        return el.blur()
    }
  }

  const reading = open ? readAmountJa(value) : null

  return (
    <>
      <input
        ref={inputRef}
        aria-label={label}
        inputMode={touch ? 'none' : 'numeric'}
        data-amount=""
        autoComplete="off"
        className={className}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => {
          setFocused(true)
          setHasNext(nextAmountInput(e.currentTarget) !== null)
        }}
        onKeyDown={(e) => {
          // PC: k（キロ）で 000 を入れる。日本語入力の変換中は邪魔しない
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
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
      {open && touch && (
        <AmountKeypad inputRef={inputRef} reading={reading} deduction={deduction} hasNext={hasNext} onKey={onKey} />
      )}
      {popover &&
        createPortal(
          <div
            ref={keysRef}
            className="amount-keys"
            role="group"
            aria-label={`${label}の入力補助`}
            style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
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
