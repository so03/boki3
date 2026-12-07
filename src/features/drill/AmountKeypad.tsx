import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** テンキーが開いている数。欄を移るときに下の余白が一瞬消えて画面が跳ねないよう数える */
let openKeypads = 0

export type KeypadKey =
  | { kind: 'text'; text: string }
  | { kind: 'backspace' }
  | { kind: 'clear' }
  | { kind: 'sign' }
  | { kind: 'next' }
  | { kind: 'done' }

/**
 * スマホ用の金額テンキー。OS のキーボードの代わりに画面下に出す。
 * 押しても入力欄からフォーカスを外さない。入力欄が隠れないよう、ページの下に余白を足して欄を上に送る。
 */
export function AmountKeypad({
  inputRef,
  reading,
  deduction,
  hasNext,
  onKey,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  /** 金額の読み（1万2,000円など） */
  reading: string | null
  /** 控除額の欄なら △ キーを出す */
  deduction: boolean
  /** 次の金額欄があれば「次へ」、なければ「完了」 */
  hasNext: boolean
  onKey: (key: KeypadKey) => void
}) {
  const padRef = useRef<HTMLDivElement>(null)

  // ページの下にテンキーの高さぶんの余白を足し、入力欄がテンキーに隠れていたら上へ送る。
  // 画面の回転などでテンキーの高さが変わったら合わせ直す
  useLayoutEffect(() => {
    const pad = padRef.current
    if (!pad) return
    openKeypads++
    const fit = () => {
      const h = pad.offsetHeight
      document.body.style.paddingBottom = `${h}px`
      const input = inputRef.current
      if (!input) return
      const r = input.getBoundingClientRect()
      const visibleBottom = window.innerHeight - h - 8
      if (r.bottom > visibleBottom) window.scrollBy({ top: r.bottom - visibleBottom })
      else if (r.top < 8) window.scrollBy({ top: r.top - 8 })
    }
    fit()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => fit())
    ro?.observe(pad)
    return () => {
      ro?.disconnect()
      openKeypads--
      // 次の欄のテンキーが続けて開くときは余白を残す。
      // タップで閉じたときは、そのタップ（クリック）が済むまで待ってから外し、押した場所がずれないようにする
      setTimeout(() => {
        if (openKeypads === 0) document.body.style.paddingBottom = ''
      }, 400)
    }
  }, [inputRef])

  const key = (label: string, k: KeypadKey, opts: { className?: string; aria?: string } = {}) => (
    <button
      type="button"
      tabIndex={-1}
      className={opts.className}
      aria-label={opts.aria}
      onClick={() => onKey(k)}
    >
      {label}
    </button>
  )
  const digit = (d: string) => key(d, { kind: 'text', text: d }, { aria: d.length > 1 ? `${d}を入れる` : undefined })

  return createPortal(
    <div
      ref={padRef}
      className="amount-keypad"
      role="group"
      aria-label="金額テンキー"
      // 押しても入力欄からフォーカスを外さない
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="keypad-head">
        <span className="amount-reading" aria-live="polite">
          {reading ?? ''}
        </span>
        {key('完了', { kind: 'done' }, { className: 'keypad-done' })}
      </div>
      <div className="keypad-grid">
        {digit('7')}
        {digit('8')}
        {digit('9')}
        {key('⌫', { kind: 'backspace' }, { aria: '1文字消す', className: 'keypad-fn' })}
        {digit('4')}
        {digit('5')}
        {digit('6')}
        {key('C', { kind: 'clear' }, { aria: '全部消す', className: 'keypad-fn' })}
        {digit('1')}
        {digit('2')}
        {digit('3')}
        {digit('000')}
        {digit('0')}
        {digit('00')}
        {deduction ? key('△', { kind: 'sign' }, { aria: '△を付け外し', className: 'keypad-fn' }) : <span />}
        {key(hasNext ? '次へ' : '完了', hasNext ? { kind: 'next' } : { kind: 'done' }, { className: 'keypad-next' })}
      </div>
    </div>,
    document.body,
  )
}
