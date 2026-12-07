import { describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { pickWeighted, priority, recordAnswer, topicStats, wrongQuestions } from './records'

describe('records', () => {
  const [a, b] = journalQuestions
  it('解答を記録し、直近の結果で復習対象を決める', () => {
    let r = recordAnswer({}, a.id, false, 't1')
    r = recordAnswer(r, b.id, true, 't1')
    expect(wrongQuestions([a, b], r)).toEqual([a])
    r = recordAnswer(r, a.id, true, 't2')
    expect(r[a.id]).toEqual({ attempts: 2, correct: 1, lastCorrect: true, lastAt: 't2' })
    expect(wrongQuestions([a, b], r)).toEqual([])
    expect(topicStats([a, b, journalQuestions[2]], r)).toEqual({ total: 3, tried: 2, mastered: 2 })
  })
})

describe('pickWeighted', () => {
  it('優先度: 間違い > 未着手 > 不安定 > 安定', () => {
    const wrong = { attempts: 1, correct: 0, lastCorrect: false, lastAt: '' }
    const shaky = { attempts: 2, correct: 1, lastCorrect: true, lastAt: '' }
    const solid = { attempts: 2, correct: 2, lastCorrect: true, lastAt: '' }
    expect(priority(wrong)).toBeGreaterThan(priority(undefined))
    expect(priority(undefined)).toBeGreaterThan(priority(shaky))
    expect(priority(shaky)).toBeGreaterThan(priority(solid))
  })
  it('重複なしで指定数を選び、問題数が足りなければ全問', () => {
    const picked = pickWeighted(journalQuestions, {}, 15)
    expect(picked).toHaveLength(15)
    expect(new Set(picked.map((q) => q.id)).size).toBe(15)
    expect(pickWeighted(journalQuestions.slice(0, 3), {}, 15)).toHaveLength(3)
  })
  it('間違えた問題が選ばれやすい', () => {
    const qs = journalQuestions.slice(0, 10)
    const records = recordAnswer({}, qs[9].id, false, 't')
    let hits = 0
    let seed = 1
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < 1000; i++) if (pickWeighted(qs, records, 1, rand)[0].id === qs[9].id) hits++
    // 重み 5/(9*3+5)≈0.16、均等なら0.1
    expect(hits).toBeGreaterThan(130)
  })
})
