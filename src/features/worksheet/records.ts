export interface WorksheetRecord {
  attempts: number
  lastScore: number
  bestScore: number
  lastAt: string
}

export type WorksheetRecords = Record<string, WorksheetRecord>

export function recordWorksheet(records: WorksheetRecords, id: string, score: number, at: string): WorksheetRecords {
  const prev = records[id]
  return {
    ...records,
    [id]: {
      attempts: (prev?.attempts ?? 0) + 1,
      lastScore: score,
      bestScore: Math.max(prev?.bestScore ?? 0, score),
      lastAt: at,
    },
  }
}
