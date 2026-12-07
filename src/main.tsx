import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { APP_FONT_KEY, applyAppFont, toAppFont } from './lib/fonts/appFont'
import { loadStored } from './lib/storage'

// 描画より先に書体を決め、Webフォントの読み込みを早く始める
applyAppFont(toAppFont(loadStored<unknown>(APP_FONT_KEY, 'system')))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
