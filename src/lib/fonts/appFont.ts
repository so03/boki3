/**
 * アプリ全体の書体（端末ごとの好みなので同期しない）。
 * Webフォントは選んだときだけ読み込む。フォントは日本語の文字ごとに分割されていて（unicode-range）、
 * 画面に出ている文字の分だけダウンロードされる。
 */
export type AppFont = 'system' | 'zen' | 'mplus' | 'plex'

export const APP_FONT_KEY = 'appFont'

export interface AppFontOption {
  id: AppFont
  label: string
  note: string
  /** Webフォントの読み込み（細字 300 と太字 700 の2種類） */
  load?: () => Promise<unknown>
}

export const appFonts: AppFontOption[] = [
  { id: 'system', label: '端末の標準', note: 'いちばん速く表示されます' },
  {
    id: 'zen',
    label: 'Zen Kaku Gothic New',
    note: '細く、平たい印象。英数字は桁のそろう書体で表示',
    load: () =>
      Promise.all([
        import('@fontsource/zen-kaku-gothic-new/300.css'),
        import('@fontsource/zen-kaku-gothic-new/700.css'),
        import('./latin-digits.css'),
      ]),
  },
  {
    id: 'mplus',
    label: 'M PLUS 1p',
    note: '細く、すっきりした印象',
    load: () => Promise.all([import('@fontsource/m-plus-1p/300.css'), import('@fontsource/m-plus-1p/700.css')]),
  },
  {
    id: 'plex',
    label: 'IBM Plex Sans JP',
    note: '細めで、かっちりした印象',
    load: () =>
      Promise.all([import('@fontsource/ibm-plex-sans-jp/300.css'), import('@fontsource/ibm-plex-sans-jp/700.css')]),
  },
]

export const defaultAppFont = (): AppFont => 'system'

/** 保存値を検査する（知らない値・壊れた値は端末の標準） */
export function toAppFont(v: unknown): AppFont {
  return appFonts.some((f) => f.id === v) ? (v as AppFont) : 'system'
}

const loaded = new Set<AppFont>()

/** 書体を画面に反映する。Webフォントの読み込みに失敗しても、端末の標準の書体で表示が続く。 */
export function applyAppFont(font: AppFont): void {
  const option = appFonts.find((f) => f.id === font)
  if (option?.load && !loaded.has(font)) {
    loaded.add(font)
    option.load().catch(() => {
      // オフラインなどで失敗したら、通信が戻ったときに読み込み直す
      loaded.delete(font)
      window.addEventListener(
        'online',
        () => {
          if (document.documentElement.dataset.font === font) applyAppFont(font)
        },
        { once: true },
      )
    })
  }
  document.documentElement.dataset.font = font
}
