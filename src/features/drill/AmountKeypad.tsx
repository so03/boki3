import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** テンキーが開いている数。欄を移るときに下の余白が一瞬消えて画面が跳ねないよう数える */
let openKeypads = 0
/** 閉じた後、ページ下の余白を外せるようになるまで待つスクロール監視 */
let waitingRelease: (() => void) | null = null

/**
 * テンキーを閉じた後、ページ下に足した余白を外す。
 * 余白が画面に見えている（ページの一番下までスクロールしている）ときに外すと、
 * ページが余白の高さぶん下へ跳ね、次にタップした場所に別のボタンが来てしまう。
 * そのときは外さずに待ち、スクロールして余白が画面外に出たところで外す（見た目は変わらない）。
 */
function releaseBottomPadding() {
  waitingRelease?.()
  waitingRelease = null
  const tryRelease = () => {
    if (openKeypads > 0) return true
    const pad = parseFloat(document.body.style.paddingBottom) || 0
    const viewBottom = window.scrollY + window.innerHeight
    if (pad > 0 && viewBottom > document.documentElement.scrollHeight - pad + 1) return false
    document.body.style.paddingBottom = ''
    return true
  }
  if (tryRelease()) return
  const onScroll = () => {
    if (!tryRelease()) return
    window.removeEventListener('scroll', onScroll)
    waitingRelease = null
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  waitingRelease = () => window.removeEventListener('scroll', onScroll)
}

/** 指で押して入力したキーの位置と時刻。この直後に来るクリックは入力済みなので捨てる */
const recentPresses: { x: number; y: number; t: number }[] = []
const GHOST_MS = 800
const GHOST_PX = 40
let ghostGuardInstalled = false
const rememberPress = (x: number, y: number) => recentPresses.push({ x, y, t: performance.now() })

/**
 * キーは指を離した時点（pointerup）で入力する。ブラウザはその後に click を送ってくるが、
 * 「完了」「次へ」でテンキーが消えた後だと、その click が下にあった要素（科目欄や「解答する」）に当たってしまう。
 * キーを押した直後・同じ場所への click と mousedown は、テンキーが消えていても捨てる。
 */
function installGhostGuard() {
  if (ghostGuardInstalled) return
  ghostGuardInstalled = true
  const isGhost = (e: MouseEvent, consume: boolean) => {
    const now = performance.now()
    while (recentPresses.length && now - recentPresses[0].t > GHOST_MS) recentPresses.shift()
    const i = recentPresses.findIndex((p) => Math.hypot(e.clientX - p.x, e.clientY - p.y) < GHOST_PX)
    if (i < 0) return false
    if (consume) recentPresses.splice(i, 1)
    return true
  }
  const block = (consume: boolean) => (e: MouseEvent) => {
    if (!isGhost(e, consume)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  window.addEventListener('mousedown', block(false), true)
  window.addEventListener('mouseup', block(false), true)
  window.addEventListener('click', block(true), true)
  // 次のタップが始まったら、前のタップの click はもう来ない
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Element && e.target.closest('.amount-keypad'))) recentPresses.length = 0
    },
    true,
  )
}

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
    waitingRelease?.()
    waitingRelease = null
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
      setTimeout(releaseBottomPadding, 400)
    }
  }, [inputRef])

  // 押している指ごとのキーと押した位置。指を離したときに、押し始めたキーを入力する。
  // click で入力すると、速く打って前の指が離れる前に次の指が触れたとき（ロールオーバー）や、
  // 押している間に指が少し動いたときに、ブラウザが click を出さず入力が抜けてしまう
  const pressed = useRef(new Map<number, { key: KeypadKey; x: number; y: number }>())

  const commit = (p: { key: KeypadKey; x: number; y: number }) => {
    rememberPress(p.x, p.y)
    onKey(p.key)
  }

  const onDown = (k: KeypadKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    installGhostGuard()
    // 前の指を離す前に次のキーに触れたら、前のキーをここで入力する（押した順に入るように）
    for (const [id, p] of pressed.current) {
      pressed.current.delete(id)
      commit(p)
    }
    pressed.current.set(e.pointerId, { key: k, x: e.clientX, y: e.clientY })
    // マウスでも離した位置ではなく、押したキーに pointerup が届くようにする（タッチは最初からそうなる）
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = pressed.current.get(e.pointerId)
    if (!p) return
    pressed.current.delete(e.pointerId)
    // キーから大きく外れた所で離したら、押すのをやめたとみなす
    const r = e.currentTarget.getBoundingClientRect()
    const m = r.height / 2
    if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) return
    commit({ ...p, x: e.clientX, y: e.clientY })
  }
  const onCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pressed.current.delete(e.pointerId)
  }

  const key = (label: string, k: KeypadKey, opts: { className?: string; aria?: string } = {}) => (
    <button
      type="button"
      tabIndex={-1}
      className={opts.className}
      aria-label={opts.aria}
      onPointerDown={onDown(k)}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      // 指で押した分は pointerup で入力済み（その click はガードで捨てる）。ここに来るのは読み上げソフトなどからの操作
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
