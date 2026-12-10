import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** テンキーが開いている数。欄を移るときに下の余白が一瞬消えて画面が跳ねないよう数える */
let openKeypads = 0
/** 閉じた後、余白を外し始めるまでのタイマー */
let releaseTimer: ReturnType<typeof setTimeout> | undefined
/** 閉じた後、ページ下の余白を外し終えるまでの監視を止める */
let waitingRelease: (() => void) | null = null

/**
 * テンキーを閉じた後、ページ下に足した余白を外す。
 * 余白が画面に見えている（ページの一番下までスクロールしている）ときに一度に外すと、
 * ページが余白の高さぶん下へ跳ね、次にタップした場所に別のボタンが来てしまう。
 * そこで、今のスクロール位置を保つのに要る分だけ余白を残し、上へスクロールするにつれて減らしていく
 * （画面に見えている部分は動かない）。別の画面へ移ったときは、すぐに外す。
 */
function releaseBottomPadding() {
  waitingRelease?.()
  waitingRelease = null
  const startHref = location.href
  const shrink = () => {
    if (openKeypads > 0) return true
    const pad = parseFloat(document.body.style.paddingBottom) || 0
    if (pad === 0) return true
    // 一番上にいるとき・別の画面へ移ったときは、外しても見えている部分は動かない
    if (window.scrollY <= 0 || location.href !== startHref) {
      document.body.style.paddingBottom = ''
      return true
    }
    // 余白を除いたページの下端（scrollHeight は画面の高さより小さくならないので、body の箱から測る）
    const body = document.body
    const contentBottom =
      body.getBoundingClientRect().bottom + window.scrollY - pad + (parseFloat(getComputedStyle(body).marginBottom) || 0)
    const need = Math.max(0, Math.ceil(window.scrollY + window.innerHeight - contentBottom))
    if (need >= pad) return false
    document.body.style.paddingBottom = need > 0 ? `${need}px` : ''
    return need === 0
  }
  if (shrink()) return
  const onChange = () => {
    if (shrink()) stop()
  }
  const onRoute = () => {
    if (openKeypads === 0) document.body.style.paddingBottom = ''
    stop()
  }
  // 解答後に解説が出るなど、スクロールせずに中身が変わったときも測り直す
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onChange)
  const stop = () => {
    ro?.disconnect()
    window.removeEventListener('scroll', onChange)
    window.removeEventListener('resize', onChange)
    window.removeEventListener('hashchange', onRoute)
    window.removeEventListener('popstate', onRoute)
    waitingRelease = null
  }
  ro?.observe(document.body)
  window.addEventListener('scroll', onChange, { passive: true })
  window.addEventListener('resize', onChange)
  window.addEventListener('hashchange', onRoute)
  window.addEventListener('popstate', onRoute)
  waitingRelease = stop
}

/** 指で押して入力したキーの位置と時刻。この直後に来るクリックは入力済みなので捨てる */
const recentPresses: { x: number; y: number; t: number }[] = []
const GHOST_MS = 800
const GHOST_PX = 40
/** ブラウザが指を離してから click を送るまでの余裕 */
const GHOST_SETTLE_MS = 300
let ghostGuardInstalled = false
const rememberPress = (x: number, y: number) => recentPresses.push({ x, y, t: performance.now() })
/**
 * 入力を済ませた（または取り消した）が、まだ指が離れていないポインター。
 * 指を離した時点の位置・時刻で改めて記録し、その後の click を捨てる（長押しや指の移動で記録が外れないように）
 */
const settledPointers = new Set<number>()
/** 「次へ」を押したまま触れたキー。指を離したときに次の欄のテンキーで入力する */
const carriedKeys = new Map<number, KeypadKey>()
/** 今開いているテンキーのキー入力 */
let activeOnKey: ((k: KeypadKey) => void) | null = null
/** テンキーのキーに指（またはマウス）で最後に触れた・離した時刻。この直後の click は入力済みの押下から来たもの */
let lastKeyPointer = -Infinity
const markKeyPointer = () => {
  lastKeyPointer = performance.now()
}
const POINTER_CLICK_MS = 1000

/** 「完了」で閉じた後、指を離した後に遅れて来る click を受け止める覆いを出しておく時間 */
const SHIELD_MS = 500
/** 覆いを出してからこの時間が過ぎた後のタッチは、遅れた click ではなく次の操作とみなして通す */
const SHIELD_PASS_MS = 150
/** 今出ている覆いを外す */
let removeShield: (() => void) | null = null

/**
 * 「完了」などでテンキーを閉じたとき、テンキーのあった場所（と少し上）に透明な覆いをしばらく置く。
 * iPhone の Safari は、指を離した後の click を近くの押せる要素へ寄せて送ることがあり、位置では見分けきれない。
 * 覆いがあれば、その click は下にあった科目欄や「解答する」には届かない。
 * 遅れた click を1回受け止めたとき・次の操作が始まったとき・テンキーがまた開いたとき・時間が経ったときに外す。
 */
function shieldClosedArea(rect: DOMRect) {
  removeShield?.()
  const shield = document.createElement('div')
  shield.className = 'amount-keypad-shield'
  shield.setAttribute('aria-hidden', 'true')
  const top = Math.max(0, rect.top - GHOST_PX)
  Object.assign(shield.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${top}px`,
    width: `${rect.width}px`,
    height: `${rect.bottom - top}px`,
    zIndex: '31',
    touchAction: 'manipulation',
  })
  const born = performance.now()
  const swallow = (e: Event) => {
    e.preventDefault()
    e.stopPropagation()
  }
  const remove = () => {
    clearTimeout(timer)
    shield.remove()
    if (removeShield === remove) removeShield = null
  }
  // 覆いを出してしばらく経ってからのタッチは次の操作なので、覆いを外して下の要素に届ける
  // （click はこの後に、その時点で指の下にある要素へ送られる）
  shield.addEventListener('pointerdown', (e) => {
    if (performance.now() - born >= SHIELD_PASS_MS) remove()
    else swallow(e)
  })
  shield.addEventListener('mousedown', swallow)
  shield.addEventListener('mouseup', swallow)
  shield.addEventListener('click', (e) => {
    swallow(e)
    remove()
  })
  const timer = setTimeout(remove, SHIELD_MS)
  removeShield = remove
  document.body.appendChild(shield)
}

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
    // 遅れた click をここで受け止めたなら、覆いはもう要らない
    if (consume) removeShield?.()
  }
  window.addEventListener('mousedown', block(false), true)
  window.addEventListener('mouseup', block(false), true)
  window.addEventListener('click', block(true), true)
  // 次のタップが始まったら、少し前のタップの click はもう来ない（同じ場所をすぐ押し直したときに捨てないように）。
  // 離した直後の別の指のタッチでは消さない（click がまだ来ていないことがある）
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target instanceof Element && e.target.closest('.amount-keypad')) return
      const now = performance.now()
      for (let i = recentPresses.length - 1; i >= 0; i--) if (now - recentPresses[i].t > GHOST_SETTLE_MS) recentPresses.splice(i, 1)
    },
    true,
  )
  window.addEventListener(
    'pointerup',
    (e) => {
      if (!settledPointers.delete(e.pointerId)) return
      markKeyPointer()
      rememberPress(e.clientX, e.clientY)
      const k = carriedKeys.get(e.pointerId)
      carriedKeys.delete(e.pointerId)
      if (k) activeOnKey?.(k)
    },
    true,
  )
  window.addEventListener(
    'pointercancel',
    (e) => {
      settledPointers.delete(e.pointerId)
      carriedKeys.delete(e.pointerId)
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

interface Press {
  key: KeypadKey
  el: HTMLElement
  /** 指の今の位置 */
  x: number
  y: number
}

/** キーの上か（キーの高さの半分までのはみ出しは押したままとみなす） */
function onKeyArea(el: HTMLElement, x: number, y: number) {
  const r = el.getBoundingClientRect()
  const m = r.height / 2
  return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m
}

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
    removeShield?.()
    clearTimeout(releaseTimer)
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
      clearTimeout(releaseTimer)
      releaseTimer = setTimeout(releaseBottomPadding, 400)
    }
  }, [inputRef])

  // 押している指ごとのキー・ボタン・指の今の位置。指を離したときに、押し始めたキーを入力する。
  // click で入力すると、速く打って前の指が離れる前に次の指が触れたとき（ロールオーバー）や、
  // 押している間に指が少し動いたときに、ブラウザが click を出さず入力が抜けてしまう
  const pressed = useRef(new Map<number, Press>())
  const onKeyRef = useRef(onKey)
  useLayoutEffect(() => {
    onKeyRef.current = onKey
  })
  useLayoutEffect(() => {
    const f = (k: KeypadKey) => onKeyRef.current(k)
    activeOnKey = f
    return () => {
      if (activeOnKey === f) activeOnKey = null
    }
  }, [])

  const commit = (k: KeypadKey, x: number, y: number) => {
    rememberPress(x, y)
    // 閉じる前にテンキーの場所を測っておき、閉じた後の click を受け止める。
    // 「次へ」でも次の欄が見つからなければ閉じるので覆う（次の欄のテンキーが開けば、そのときに外す）
    const rect = k.kind === 'done' || k.kind === 'next' ? padRef.current?.getBoundingClientRect() : undefined
    onKey(k)
    if (rect) shieldClosedArea(rect)
  }

  const onDown = (k: KeypadKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    installGhostGuard()
    markKeyPointer()
    // 前の指を離す前に次のキーに触れたら、前のキーをここで入力する（押した順に入るように）。
    // キーから指を外して取り消そうとしている指は入力しない
    let closed: 'done' | 'next' | null = null
    for (const [id, p] of pressed.current) {
      pressed.current.delete(id)
      // この指が後で離れたときの click も捨てる
      settledPointers.add(id)
      if (!onKeyArea(p.el, p.x, p.y)) continue
      commit(p.key, p.x, p.y)
      if (p.key.kind === 'done' || p.key.kind === 'next') closed = p.key.kind
    }
    // 「完了」「次へ」でこのテンキーが閉じたら、今触れた指の click は下へ通さない。
    // 「次へ」なら、そのキーは指を離したときに次の欄へ入力する（速く打っても次の欄の1文字目が抜けないように）
    if (closed) {
      settledPointers.add(e.pointerId)
      if (closed === 'next' && k.kind === 'text') carriedKeys.set(e.pointerId, k)
      return
    }
    pressed.current.set(e.pointerId, { key: k, el: e.currentTarget, x: e.clientX, y: e.clientY })
    // マウスでも離した位置ではなく、押したキーに pointerup が届くようにする（タッチは最初からそうなる）
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = pressed.current.get(e.pointerId)
    if (!p) return
    p.x = e.clientX
    p.y = e.clientY
  }
  const onUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = pressed.current.get(e.pointerId)
    if (!p) return
    pressed.current.delete(e.pointerId)
    markKeyPointer()
    // キーから大きく外れた所で離したら、押すのをやめたとみなす（その後の click でも入力しない）
    if (!onKeyArea(p.el, e.clientX, e.clientY)) {
      rememberPress(e.clientX, e.clientY)
      return
    }
    commit(p.key, e.clientX, e.clientY)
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
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      // 指で押した分は pointerup で入力済み。その click は、ガードで捨てきれなくても（位置が寄せられたときなど）ここで無視する。
      // 「次へ」の後は同じ場所に次の欄のテンキーが開くので、そのキーに当たっても入力しない。
      // 入力するのは、指で触れずに来た click（読み上げソフトなどからの操作）だけ
      onClick={() => {
        if (performance.now() - lastKeyPointer < POINTER_CLICK_MS) return
        onKey(k)
      }}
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
