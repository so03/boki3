import { APP_FONT_KEY, appFonts, defaultAppFont, toAppFont, type AppFont } from '../../lib/fonts/appFont'
import { useStoredState } from '../../lib/storage'

/** アプリ全体の書体を選ぶ（端末ごとの好みなので同期しない） */
export function FontSection() {
  const [stored, setFont] = useStoredState<AppFont>(APP_FONT_KEY, defaultAppFont)
  const font = toAppFont(stored)

  return (
    <>
      <h3>文字の書体</h3>
      <p className="muted small">
        アプリ全体の書体を選べます（この端末だけの設定です）。Webフォントは選んだときだけ読み込まれ、表示している文字の分だけダウンロードされます。
      </p>
      <div className="font-choices" role="radiogroup" aria-label="文字の書体">
        {appFonts.map((f) => (
          <label key={f.id} className={font === f.id ? 'font-choice active' : 'font-choice'}>
            <input type="radio" name="app-font" checked={font === f.id} onChange={() => setFont(f.id)} />
            <span>
              <strong>{f.label}</strong>
              <span className="muted small"> {f.note}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="font-sample">
        <strong>見本</strong>　得意先から売掛金 ¥123,456 を現金で回収した。
        <br />
        <span className="num">1,000,000　987,654　80,000</span>　繰越利益剰余金・減価償却累計額
      </p>
    </>
  )
}
