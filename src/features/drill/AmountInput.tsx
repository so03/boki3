import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatAmountInput, insertAtSelection, readAmountJa, toggleDeduction } from '../../lib/journal'

/** 入力補助のボタン。0の数を打ち間違えないよう、まとめて入れる */
const ZERO_KEYS = ['00', '000'] as const

/** 入力補助の高さ（index.css の .amount-keys と合わせる）と入力欄との間隔 */
const KEYS_HEIGHT = 40
const GAP = 4

interface KeysPos {
  top: number
  left: number
}

/** 入力補助を出す側。開いている間は同じ側に出し続ける（読みの幅が変わるたびに跳ねないように） */
type Side = 'left' | 'above' | 'below'

/** 左に出すとき、入力欄の左端に重なってよい幅の上限（欄の幅に対する割合） */
const LEFT_OVERLAP = 0.4

let measureCtx: CanvasRenderingContext2D | null | undefined
/** 入力欄の左側で、文字が入っていない幅（金額は右寄せなので、ここなら入力補助を重ねても数字を隠さない） */
function emptyLeftWidth(input: HTMLInputElement, width: number): number {
  if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) return 0
  const cs = getComputedStyle(input)
  // font の一括指定は font-variant-numeric などがあると空になるので、個別の値から組み立てる
  measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const text = measureCtx.measureText(input.value).width
  const used = text + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0) + 8
  return Math.max(0, Math.min(width * LEFT_OVERLAP, width - used))
}

/**
 * 入力補助を置く位置。次の行の入力欄を隠さないよう、同じ行の入力欄の左（科目欄の上）に出す。
 * 左に入りきらないときは入力欄の上、上が画面からはみ出すなら下に出す（下に出すと、次にタップする下の行の欄を隠しやすい）。
 * 左には、欄の左側の文字が入っていない部分までは重ねてよい（入力中の数字は隠さない）。
 * 上にも下にも入りきらないときは広い側に、画面内に収めて出す（ボタンが押せなくならないように）。
 */
function placeKeys(input: HTMLInputElement, keys: HTMLElement, locked: Side | null): { pos: KeysPos; side: Side } {
  const r = input.getBoundingClientRect()
  const w = keys.offsetWidth
  const vv = window.visualViewport
  const viewTop = vv ? vv.offsetTop : 0
  const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const clampTop = (t: number) => Math.max(viewTop + GAP, Math.min(t, viewBottom - GAP - KEYS_HEIGHT))
  const leftPos = Math.max(GAP, r.left - GAP - w)
  const fits: Record<Side, boolean> = {
    left: leftPos + w + GAP - r.left <= emptyLeftWidth(input, r.width),
    above: r.top - GAP - KEYS_HEIGHT >= viewTop + GAP,
    below: r.bottom + GAP + KEYS_HEIGHT <= viewBottom - GAP,
  }
  // 左に入るなら左（一度上や下に出ても、数字を消して左に入るようになれば戻す）
  const side: Side = fits.left
    ? 'left'
    : locked && locked !== 'left' && fits[locked]
      ? locked
      : fits.above
        ? 'above'
        : fits.below
          ? 'below'
          : r.top - viewTop >= viewBottom - r.bottom
            ? 'above'
            : 'below'
  if (side === 'left') return { pos: { top: clampTop(r.top + r.height / 2 - KEYS_HEIGHT / 2), left: leftPos }, side }
  const maxLeft = document.documentElement.clientWidth - GAP - w
  const left = Math.max(GAP, Math.min(r.right - w, maxLeft))
  const top = side === 'above' ? r.top - GAP - KEYS_HEIGHT : r.bottom + GAP
  return { pos: { top: clampTop(top), left }, side }
}

/**
 * 金額の入力欄。数字キーボードを出し、入力を終えたら桁区切り（50,000）で表示し直す。
 * 入力中は整形しないので、カーソル位置が飛ばない。
 *
 * 入力中は欄の横に「00」「000」ボタンと金額の読み（5万円など）を出し、
 * 0の数を数えずに入力・確認できるようにする。控除額の欄には △ の付け外しボタンも出す
 * （スマホの数字キーボードには △ がないため）。PC では k キーでも「000」を入れられる。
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
  const inputRef = useRef<HTMLInputElement>(null)
  const keysRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [pos, setPos] = useState<KeysPos | null>(null)
  // 差し込み後に戻すカーソル位置（value の反映後に設定する）
  const pendingCaret = useRef<number | null>(null)
  // フォーカス中に無効になっても blur が来ないブラウザがあるので、ここで閉じる
  if (disabled && focused) setFocused(false)
  const open = focused && !disabled

  useLayoutEffect(() => {
    const el = inputRef.current
    if (pendingCaret.current == null || !el) return
    el.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  const side = useRef<Side | null>(null)
  const place = useCallback(() => {
    const input = inputRef.current
    const keys = keysRef.current
    if (!input || !keys) return
    const { pos: next, side: s } = placeKeys(input, keys, side.current)
    side.current = s
    setPos((p) => (p && p.top === next.top && p.left === next.left ? p : next))
  }, [])

  // 開いたときと、読みが変わって幅が変わったときに置き直す。
  // 描画前に測って置き直すので、前回の位置が一瞬見えることはない
  useLayoutEffect(() => {
    if (open) place()
    else side.current = null
  }, [open, value, place])

  // 補助は画面に固定して出す（表の横スクロール枠で切れないように）。
  // スクロールやキーボードの開閉で入力欄が動いたら追いかける。
  useEffect(() => {
    if (!open) return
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
  }, [open, place])

  // スマホ：入力欄と入力補助以外（ボタンや余白）をタップしたら入力を終える。
  // iOS はボタンや余白のタップだけでは入力欄からフォーカスが外れず、キーボードと入力補助が出たままになるため。
  // スクロールのために指を動かしたときは閉じない。他の入力欄・プルダウンはそのままフォーカスが移るので任せる
  useEffect(() => {
    if (!open || !window.matchMedia('(pointer: coarse)').matches) return
    let start: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      const t = e.target
      const skip = t instanceof Element && (t === inputRef.current || t.closest('.amount-keys, select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])'))
      start = skip ? null : { x: e.clientX, y: e.clientY }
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
  }, [open])

  const insert = (text: string) => {
    const el = inputRef.current
    if (!el) return
    const next = insertAtSelection(el.value, text, el.selectionStart, el.selectionEnd)
    pendingCaret.current = next.caret
    onChange(next.value)
  }

  const toggleSign = () => {
    const el = inputRef.current
    if (!el) return
    const next = toggleDeduction(el.value)
    pendingCaret.current = next.length
    onChange(next)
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
      {open &&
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
            {deduction && (
              <button type="button" tabIndex={-1} aria-label="△を付け外し" onClick={toggleSign}>
                △
              </button>
            )}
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
