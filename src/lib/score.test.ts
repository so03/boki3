import { describe, expect, it } from 'vitest'
import { accuracy, isPassing } from './score'

describe('accuracy', () => {
  it('解答数0なら0', () => expect(accuracy(0, 0)).toBe(0))
  it('切り捨てで計算する', () => expect(accuracy(2, 3)).toBe(66))
})

describe('isPassing', () => {
  it('70点以上で合格', () => {
    expect(isPassing(70)).toBe(true)
    expect(isPassing(69)).toBe(false)
  })
})
