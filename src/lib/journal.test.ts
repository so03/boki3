import { describe, expect, it } from 'vitest'
import { formatAmountInput, isCorrectEntry, parseAmount, toLines } from './journal'

const expected = {
  debit: [
    { account: '旅費交通費', amount: 4000 },
    { account: '消耗品費', amount: 2500 },
  ],
  credit: [{ account: '当座預金', amount: 6500 }],
}

describe('parseAmount', () => {
  it('カンマ・全角・円を許容', () => {
    expect(parseAmount('1,000')).toBe(1000)
    expect(parseAmount('２５００円')).toBe(2500)
  })
  it('空や数値以外は NaN', () => {
    expect(parseAmount('')).toBeNaN()
    expect(parseAmount('12a')).toBeNaN()
    expect(parseAmount('-5')).toBeNaN()
  })
})

describe('formatAmountInput', () => {
  it('桁区切りに整形し、読めない入力はそのまま', () => {
    expect(formatAmountInput('50000')).toBe('50,000')
    expect(formatAmountInput('５００００円')).toBe('50,000')
    expect(formatAmountInput('1,2345')).toBe('12,345')
    expect(formatAmountInput('')).toBe('')
    expect(formatAmountInput('12a')).toBe('12a')
    expect(formatAmountInput('△8000')).toBe('△8,000')
    expect(formatAmountInput('12345678901234567890')).toBe('12,345,678,901,234,567,890')
    expect(formatAmountInput('007')).toBe('7')
  })
})

describe('isCorrectEntry', () => {
  it('行の順序は問わない', () => {
    const answer = {
      debit: [
        { account: '消耗品費', amount: 2500 },
        { account: '旅費交通費', amount: 4000 },
      ],
      credit: [{ account: '当座預金', amount: 6500 }],
    }
    expect(isCorrectEntry(answer, expected)).toBe(true)
  })
  it('同じ科目を分けて書いても合算で判定', () => {
    const answer = {
      debit: expected.debit,
      credit: [
        { account: '当座預金', amount: 6000 },
        { account: '当座預金', amount: 500 },
      ],
    }
    expect(isCorrectEntry(answer, expected)).toBe(true)
  })
  it('科目・金額・借貸の誤りは不正解', () => {
    expect(isCorrectEntry({ ...expected, credit: [{ account: '現金', amount: 6500 }] }, expected)).toBe(false)
    expect(isCorrectEntry({ ...expected, credit: [{ account: '当座預金', amount: 6000 }] }, expected)).toBe(false)
    expect(isCorrectEntry({ debit: expected.credit, credit: expected.debit }, expected)).toBe(false)
    expect(isCorrectEntry({ ...expected, debit: expected.debit.slice(0, 1) }, expected)).toBe(false)
  })
  it('入力欄から未選択行を除いて変換', () => {
    expect(
      toLines([
        { account: '当座預金', amount: '6,500' },
        { account: '', amount: '' },
      ]),
    ).toEqual([{ account: '当座預金', amount: 6500 }])
  })
})
