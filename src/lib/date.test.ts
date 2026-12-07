import { describe, expect, it } from 'vitest'
import { addDays, diffDays, formatShort, isValidDate, today } from './date'

describe('date', () => {
  it('月・年をまたいで日数を足せる', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })
  it('日数差を計算できる', () => {
    expect(diffDays('2026-12-07', '2027-01-06')).toBe(30)
    expect(diffDays('2027-01-06', '2026-12-07')).toBe(-30)
  })
  it('不正な日付を弾く', () => {
    expect(isValidDate('2027-02-29')).toBe(false)
    expect(isValidDate('2027-02-28')).toBe(true)
    expect(isValidDate('20270228')).toBe(false)
  })
  it('ローカル日付と曜日付き表記', () => {
    expect(today(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07')
    expect(formatShort('2026-12-07')).toBe('12/7(月)')
  })
})
