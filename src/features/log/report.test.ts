import { describe, expect, it } from 'vitest'
import { buildReport, reportMarkdown, topicJourneys } from './report'
import { addJournalAnswer, addSeconds, type StudyLog } from './studyLog'
import type { MockRecord } from '../mock/mockExam'

const day = (date: string, attempts: number, correct: number) => ({ date, topics: { cash: { attempts, correct } } })

describe('topicJourneys', () => {
  it('直近の正答率が70%未満で苦手、80%以上に戻ったら克服', () => {
    const j = topicJourneys([day('2026-12-07', 5, 2), day('2026-12-08', 3, 2), day('2026-12-09', 5, 5)])
    expect(j).toHaveLength(1)
    expect(j[0]).toMatchObject({ topicId: 'cash', weakOn: '2026-12-07', resolvedOn: '2026-12-09', resolvedRate: 100 })
  })

  it('回数が少ないうちは判断しない', () => {
    expect(topicJourneys([day('2026-12-07', 2, 0), day('2026-12-08', 2, 0)])).toEqual([])
  })

  it('克服したあとにまた苦手になったら、克服日を消す', () => {
    const j = topicJourneys([day('2026-12-07', 5, 1), day('2026-12-08', 5, 5), day('2026-12-09', 5, 1)])
    expect(j[0].weakOn).toBe('2026-12-07')
    expect(j[0].resolvedOn).toBeUndefined()
  })

  it('70〜80%の間では状態を変えない', () => {
    const j = topicJourneys([day('2026-12-07', 5, 2), day('2026-12-08', 5, 3), day('2026-12-08', 10, 7)])
    expect(j[0].resolvedOn).toBeUndefined()
  })
})

describe('buildReport / reportMarkdown', () => {
  let log: StudyLog = {}
  log = addSeconds(log, '2026-12-07', 'pc', 'lesson', 3600)
  log = addSeconds(log, '2026-12-09', 'pc', 'journal', 1800)
  for (let i = 0; i < 5; i++) log = addJournalAnswer(log, '2026-12-09', 'pc', 'cash', i === 0)
  const mock: MockRecord = {
    at: '2026-12-09T03:00:00.000Z',
    part1: 30,
    part2: 14,
    part3: 20,
    total: 64,
    passed: false,
    seconds: 3000,
    wrongJournalIds: [],
  }
  const report = buildReport({
    startDate: '2026-12-07',
    examDate: '2027-01-06',
    todayDate: '2026-12-09',
    log,
    diary: { '2026-12-08': { text: '風邪で休み | 明日から', at: 't' } },
    mocks: [mock],
    lessonsRead: { cash: '2026-12-07' },
  })

  it('開始日から今日まで、休んだ日も含めて並べる', () => {
    expect(report.days.map((d) => d.dayNumber)).toEqual([1, 2, 3])
    expect(report.studyDays).toBe(2)
    expect(report.totalSeconds).toBe(5400)
    expect(report.journal).toEqual({ attempts: 5, correct: 1 })
    expect(report.days[1].diary).toBe('風邪で休み | 明日から')
    expect(report.days[0].events).toContain('教科書「現金・預金」を読了')
    expect(report.days[2].events.some((e) => e.includes('模試1回目 64点'))).toBe(true)
    expect(report.days[2].events.some((e) => e.includes('苦手と判明'))).toBe(true)
  })

  it('Markdown に要約・模試・日ごとの表を出す（表を壊す文字は置き換える）', () => {
    const md = reportMarkdown(report)
    expect(md).toContain('# 簿記3級 30日間の学習記録')
    expect(md).toContain('合計 1時間30分')
    expect(md).toContain('| 1回目 | 3日目')
    expect(md).toContain('| 2日目 | 12/8(火) | 休み |')
    expect(md).toContain('風邪で休み ｜ 明日から')
    expect(md).not.toContain('風邪で休み | 明日から')
  })
})

describe('buildReport の範囲', () => {
  const base = { startDate: '2026-12-07', examDate: '2027-01-06', todayDate: '2026-12-09', lessonsRead: {} }

  it('日付でない日記・時計の狂った記録で範囲が広がらない', () => {
    const r = buildReport({
      ...base,
      log: addSeconds(addSeconds({}, '1970-01-01', 'x', 'lesson', 60), '2099-01-01', 'x', 'lesson', 60),
      diary: { abc: { text: '壊れた', at: 't' } },
      mocks: [],
    })
    expect(r.days[0].date).toBe('2026-12-07')
    expect(r.days.at(-1)!.date).toBe('2026-12-09')
  })

  it('開始日より前の模試・読了も含めて1日目から数える', () => {
    const r = buildReport({
      ...base,
      log: {},
      diary: {},
      mocks: [{ at: '2026-12-05T03:00:00.000Z', part1: 0, part2: 0, part3: 0, total: 40, passed: false, seconds: 1, wrongJournalIds: [] }],
      lessonsRead: { cash: '2026-12-04' },
    })
    expect(r.startDate).toBe('2026-12-04')
    expect(r.mocks[0].dayNumber).toBe(2)
    expect(r.days[0].events).toContain('教科書「現金・預金」を読了')
  })

  it('壊れた同期データでも落ちない', () => {
    const r = buildReport({ ...base, log: null as unknown as StudyLog, diary: null as never, mocks: null as never, lessonsRead: null as never })
    expect(r.days).toHaveLength(3)
  })
})
