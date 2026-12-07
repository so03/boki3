import { addCount, countsOf, totalCounts, type DeviceCounts } from '../../lib/deviceCounts'
import { deviceId } from '../../lib/storage'

export interface WorksheetRecord {
  attempts: number
  lastScore: number
  bestScore: number
  lastAt: string
  /** 端末ごとの解答回数（同期で両端末の回数を足し合わせるため）。attempts はこの合計 */
  byDevice?: DeviceCounts
}

export type WorksheetRecords = Record<string, WorksheetRecord>

export function recordWorksheet(
  records: WorksheetRecords,
  id: string,
  score: number,
  at: string,
  device: string = deviceId(),
): WorksheetRecords {
  const prev = records[id]
  const byDevice = addCount(countsOf(prev), device)
  return {
    ...records,
    [id]: {
      attempts: totalCounts(byDevice).attempts,
      byDevice,
      lastScore: score,
      bestScore: Math.max(prev?.bestScore ?? 0, score),
      lastAt: at,
    },
  }
}
