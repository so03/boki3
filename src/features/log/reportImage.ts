import { diffDays, formatShort } from '../../lib/date'
import { PASS_LINE } from '../../lib/score'
import { ACTIVITIES, activityLabels, formatDuration, type Activity } from './studyLog'
import type { Report } from './report'

/** 学習の種類ごとの色（分類用の色を決まった順に使う。隣り合う色は色覚の違いがあっても見分けられる組み合わせ） */
const SERIES: Record<Activity, string> = {
  lesson: '#257de0',
  journal: '#f47230',
  worksheet: '#00b894',
  mock: '#f2a600',
}
const TEXT = '#191919'
const MUTED = '#666666'
const GRID = '#e6e6e6'
const SURFACE = '#ffffff'
const PASS = '#1f8a4c'

const W = 1200
const PAD = 56

function roundTop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return
  const rr = Math.max(0, Math.min(r, w / 2, h))
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
  ctx.fill()
}

/**
 * 学習記録を1枚の画像（PNG）に描く。SNS やブログにそのまま貼れるよう、要点（合計時間・模試の推移・日ごとの学習時間・
 * 克服した苦手）だけを載せる。
 */
export async function renderReportImage(r: Report): Promise<Blob> {
  await document.fonts?.ready
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
  const journeys = r.journeys.slice(0, 6)
  const H = 1040 + (journeys.length ? 70 + journeys.length * 40 : 0)
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('画像を作れませんでした')
  ctx.scale(scale, scale)
  const text = (s: string, x: number, y: number, size: number, color = TEXT, weight = 400, align: CanvasTextAlign = 'left') => {
    ctx.font = `${weight} ${size}px ${font}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(s, x, y)
  }

  ctx.fillStyle = SURFACE
  ctx.fillRect(0, 0, W, H)

  // 見出し
  const span = diffDays(r.startDate, r.examDate)
  text(`簿記3級 ${span > 0 ? `${span}日間の` : ''}学習記録`, PAD, 88, 44, TEXT, 700)
  text(`${formatShort(r.startDate)} 〜 ${formatShort(r.endDate)}（受験日 ${formatShort(r.examDate)}）`, PAD, 128, 22, MUTED)

  // 数字のタイル
  const best = r.mocks.length ? Math.max(...r.mocks.map((m) => m.total)) : null
  const tiles: [string, string][] = [
    ['合計学習時間', formatDuration(r.totalSeconds)],
    ['学習した日', `${r.studyDays}日`],
    ['仕訳を解いた回数', `${r.journal.attempts}回`],
    ['模試の最高点', best === null ? '—' : `${best}点`],
  ]
  const tileW = (W - PAD * 2 - 3 * 16) / 4
  tiles.forEach(([label, value], i) => {
    const x = PAD + i * (tileW + 16)
    ctx.fillStyle = '#f4f6f9'
    ctx.beginPath()
    ctx.roundRect(x, 160, tileW, 120, 12)
    ctx.fill()
    text(label, x + 20, 198, 20, MUTED)
    text(value, x + 20, 254, 40, TEXT, 700)
  })

  // 日ごとの学習時間（積み上げ棒）
  let y = 340
  text('日ごとの学習時間', PAD, y, 26, TEXT, 700)
  // 凡例
  let lx = W - PAD
  for (const a of [...ACTIVITIES].reverse()) {
    ctx.font = `400 18px ${font}`
    const w = ctx.measureText(activityLabels[a]).width
    lx -= w
    text(activityLabels[a], lx, y, 18, MUTED)
    lx -= 22
    ctx.fillStyle = SERIES[a]
    ctx.beginPath()
    ctx.roundRect(lx, y - 14, 14, 14, 3)
    ctx.fill()
    lx -= 20
  }
  const chartTop = y + 30
  const chartH = 220
  const chartLeft = PAD + 56
  const chartW = W - PAD - chartLeft
  const days = r.days
  const maxSec = Math.max(3600, ...days.map((d) => d.totalSeconds))
  const maxH = Math.ceil(maxSec / 3600)
  for (let h = 0; h <= maxH; h += maxH > 6 ? 2 : 1) {
    const gy = chartTop + chartH - (h / maxH) * chartH
    ctx.fillStyle = GRID
    ctx.fillRect(chartLeft, gy, chartW, 1)
    text(`${h}h`, chartLeft - 10, gy + 6, 16, MUTED, 400, 'right')
  }
  const slot = chartW / Math.max(days.length, 1)
  const barW = Math.max(4, Math.min(28, slot - 4))
  days.forEach((d, i) => {
    const x = chartLeft + i * slot + (slot - barW) / 2
    let top = chartTop + chartH
    // 1分未満の区分は描かない（細すぎて描けず、表の表示とも揃える）
    const parts = ACTIVITIES.filter((a) => d.seconds[a] >= 60)
    parts.forEach((a, j) => {
      const h = (d.seconds[a] / (maxH * 3600)) * chartH
      ctx.fillStyle = SERIES[a]
      const gap = j > 0 ? 2 : 0
      if (j === parts.length - 1) roundTop(ctx, x, top - h, barW, Math.max(0, h - gap), 4)
      else ctx.fillRect(x, top - h, barW, Math.max(0, h - gap))
      top -= h
    })
    const every = days.length > 40 ? 7 : days.length > 16 ? 5 : 1
    if (i === 0 || (i + 1) % every === 0) text(`${d.dayNumber}`, x + barW / 2, chartTop + chartH + 24, 15, MUTED, 400, 'center')
  })
  text('日目', chartLeft + chartW, chartTop + chartH + 48, 15, MUTED, 400, 'right')

  // 模擬試験の推移（折れ線）
  y = chartTop + chartH + 100
  text('模擬試験の点数', PAD, y, 26, TEXT, 700)
  const mTop = y + 30
  const mH = 200
  const mLeft = PAD + 56
  const mW = W - PAD - mLeft
  for (const v of [0, 50, 100]) {
    const gy = mTop + mH - (v / 100) * mH
    ctx.fillStyle = GRID
    ctx.fillRect(mLeft, gy, mW, 1)
    text(`${v}`, mLeft - 10, gy + 6, 16, MUTED, 400, 'right')
  }
  const passY = mTop + mH - (PASS_LINE / 100) * mH
  ctx.strokeStyle = PASS
  ctx.lineWidth = 2
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(mLeft, passY)
  ctx.lineTo(mLeft + mW, passY)
  ctx.stroke()
  ctx.setLineDash([])
  text(`合格点 ${PASS_LINE}`, mLeft + mW, passY - 8, 16, PASS, 400, 'right')
  if (r.mocks.length === 0) text('まだ受験していません', mLeft + mW / 2, mTop + mH / 2, 20, MUTED, 400, 'center')
  else {
    const step = r.mocks.length > 1 ? (mW - 80) / (r.mocks.length - 1) : 0
    const pts = r.mocks.map((m, i) => [mLeft + 40 + i * step + (r.mocks.length === 1 ? (mW - 80) / 2 : 0), mTop + mH - (m.total / 100) * mH] as const)
    ctx.strokeStyle = SERIES.lesson
    ctx.lineWidth = 2
    ctx.beginPath()
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
    ctx.stroke()
    const labelEvery = Math.ceil(r.mocks.length / 12)
    pts.forEach(([px, py], i) => {
      ctx.fillStyle = SURFACE
      ctx.beginPath()
      ctx.arc(px, py, 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = SERIES.lesson
      ctx.beginPath()
      ctx.arc(px, py, 5, 0, Math.PI * 2)
      ctx.fill()
      const last = i === pts.length - 1
      if (last || i === 0 || i % labelEvery === 0) {
        // 合格点の線と重ならないよう、合格点未満は点の下に書く
        const ly = r.mocks[i].total >= PASS_LINE ? py - 14 : py + 28
        text(`${r.mocks[i].total}`, px, ly, 17, TEXT, last ? 700 : 400, 'center')
        text(`${r.mocks[i].dayNumber}日目`, px, mTop + mH + 24, 15, MUTED, 400, 'center')
      }
    })
  }

  // 克服した苦手
  y = mTop + mH + 90
  if (journeys.length) {
    text('苦手だった論点', PAD, y, 26, TEXT, 700)
    journeys.forEach((j, i) => {
      const ry = y + 44 + i * 40
      text(j.name, PAD, ry, 20)
      const start = diffDays(r.startDate, j.weakOn) + 1
      const status = j.resolvedOn ? `${start}日目に苦手 → ${diffDays(r.startDate, j.resolvedOn) + 1}日目に克服` : `${start}日目に苦手 → 克服中`
      text(status, W - PAD, ry, 20, j.resolvedOn ? PASS : MUTED, j.resolvedOn ? 700 : 400, 'right')
    })
    y += 44 + journeys.length * 40 + 10
  }
  text('学習時間はアプリを操作していた時間の自動記録', W - PAD, H - 28, 15, MUTED, 400, 'right')

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'),
  )
}
