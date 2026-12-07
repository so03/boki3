import { describe, expect, it } from 'vitest'
import { addJournalAnswer, addSeconds, addWorksheetScore, dayTotal, formatDuration, mergeStudyLog, type StudyLog } from './studyLog'
import { mergeSnapshots, type Snapshot } from '../../lib/sync/merge'

const D = '2026-12-07'

describe('studyLog', () => {
  it('学習時間・仕訳・第2問第3問を日付と端末ごとに足していく', () => {
    let log: StudyLog = {}
    log = addSeconds(log, D, 'pc', 'lesson', 600)
    log = addSeconds(log, D, 'pc', 'lesson', 120)
    log = addSeconds(log, D, 'phone', 'journal', 300)
    log = addJournalAnswer(log, D, 'phone', 'cash', true)
    log = addJournalAnswer(log, D, 'phone', 'cash', false)
    log = addWorksheetScore(log, D, 'pc', 'w1', 6)
    log = addWorksheetScore(log, D, 'pc', 'w1', 9)
    const t = dayTotal(log, D)
    expect(t.seconds).toEqual({ lesson: 720, journal: 300, worksheet: 0, mock: 0 })
    expect(t.totalSeconds).toBe(1020)
    expect(t.topics.cash).toEqual({ attempts: 2, correct: 1 })
    expect(t.worksheets.w1).toEqual({ attempts: 2, best: 9 })
  })

  it('0秒以下は記録しない', () => {
    expect(addSeconds({}, D, 'pc', 'lesson', 0)).toEqual({})
  })

  it('同期では端末ごとに大きい方を採り、両方の端末の分を残す', () => {
    const base = addSeconds({}, D, 'pc', 'lesson', 600)
    // PC で続きを学習し、スマホは同期済みの値に自分の分を足した
    const pc = addJournalAnswer(addSeconds(base, D, 'pc', 'lesson', 300), D, 'pc', 'cash', true)
    const phone = addSeconds(base, D, 'phone', 'journal', 200)
    const m = mergeStudyLog(pc, phone)
    expect(mergeStudyLog(phone, pc)).toEqual(m)
    const t = dayTotal(m, D)
    expect(t.seconds.lesson).toBe(900)
    expect(t.seconds.journal).toBe(200)
    expect(t.topics.cash).toEqual({ attempts: 1, correct: 1 })
    // 同じものを合わせても変わらない
    expect(mergeStudyLog(m, m)).toEqual(m)
  })

  it('壊れた値があっても落ちない', () => {
    const bad = { [D]: { pc: null, phone: { seconds: { lesson: 'x' } } } } as unknown as StudyLog
    expect(dayTotal(bad, D).totalSeconds).toBe(0)
    expect(dayTotal(mergeStudyLog({}, bad), D).totalSeconds).toBe(0)
  })

  it('同期のスナップショットでも合わせられる', () => {
    const a: Snapshot = { version: 1, data: { studyLog: addSeconds({}, D, 'pc', 'lesson', 60) }, updatedAt: { studyLog: 't2' } }
    const b: Snapshot = { version: 1, data: { studyLog: addSeconds({}, D, 'phone', 'mock', 90) }, updatedAt: { studyLog: 't1' } }
    const t = dayTotal(mergeSnapshots(a, b).data.studyLog as StudyLog, D)
    expect(t.seconds.lesson).toBe(60)
    expect(t.seconds.mock).toBe(90)
  })

  it('formatDuration', () => {
    expect(formatDuration(59)).toBe('0分')
    expect(formatDuration(45 * 60)).toBe('45分')
    expect(formatDuration(3600)).toBe('1時間')
    expect(formatDuration(3900)).toBe('1時間5分')
  })
})

describe('mergeStudyLog の互換性', () => {
  it('新しい版が足した項目を消さない', () => {
    const a = { [D]: { pc: { seconds: { lesson: 60 }, extra: 1 } } } as unknown as StudyLog
    const b = { [D]: { pc: { seconds: { lesson: 120 } } } } as StudyLog
    expect(mergeStudyLog(b, a)[D].pc).toEqual({ seconds: { lesson: 120 }, extra: 1 })
  })

  it('片方が壊れていてももう片方を残す', () => {
    const good = addSeconds({}, D, 'pc', 'lesson', 60)
    const m = mergeSnapshots(
      { version: 1, data: { studyLog: null }, updatedAt: { studyLog: 't2' } },
      { version: 1, data: { studyLog: good }, updatedAt: { studyLog: 't1' } },
    )
    expect(m.data.studyLog).toEqual(good)
    const bad = { [D]: { pc: { topics: { cash: null } } } } as unknown as StudyLog
    expect(dayTotal(mergeStudyLog(good, bad), D).seconds.lesson).toBe(60)
  })
})
