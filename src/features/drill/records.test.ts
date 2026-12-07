import { describe, expect, it } from 'vitest'
import { journalQuestions } from '../../data/journalQuestions'
import { recordAnswer, topicStats, wrongQuestions } from './records'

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
