import { describe, expect, it } from 'vitest'
import { topics } from '../../data/topics'
import { practiceFor } from './practiceFor'

describe('practiceFor', () => {
  it('すべての論点に、教科書の後に解く演習が少なくとも1つある', () => {
    for (const t of topics) expect(practiceFor(t.id).length, t.id).toBeGreaterThan(0)
  })

  it('仕訳問題がある論点は論点別演習が先頭', () => {
    expect(practiceFor('cash')[0].request).toEqual({ mode: 'topic', topicId: 'cash' })
  })

  it('第3問形式の問題を論点に紐づけて出す', () => {
    const ids = practiceFor('statements').flatMap((l) => (l.request.mode === 'worksheet' ? [l.request.id] : []))
    expect(ids).toContain('q3-ws-1')
  })
})
