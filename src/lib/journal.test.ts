import { describe, expect, it } from 'vitest'
import { duplicateAccounts, duplicateAccountsNote, entryInputError, formatAmountInput, insertAtSelection, toggleDeduction, isCorrectEntry, parseAmount, readAmountJa, toLines } from './journal'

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
    expect(formatAmountInput('△')).toBe('')
  })
})

describe('insertAtSelection', () => {
  it('カーソル位置・選択範囲に差し込む', () => {
    expect(insertAtSelection('5', '000', 1, 1)).toEqual({ value: '5000', caret: 4 })
    expect(insertAtSelection('12', '00', 1, 1)).toEqual({ value: '1002', caret: 3 })
    expect(insertAtSelection('1234', '000', 1, 3)).toEqual({ value: '10004', caret: 4 })
  })
  it('位置が分からなければ末尾に足す', () => {
    expect(insertAtSelection('8', '000', null, null)).toEqual({ value: '8000', caret: 4 })
    expect(insertAtSelection('8', '000', 9, 9)).toEqual({ value: '8000', caret: 4 })
  })
})

describe('toggleDeduction', () => {
  it('先頭の△を付け外しする', () => {
    expect(toggleDeduction('8,000')).toBe('△8,000')
    expect(toggleDeduction('△8,000')).toBe('8,000')
    expect(toggleDeduction('-8000')).toBe('8000')
    expect(toggleDeduction('')).toBe('△')
  })
})

describe('readAmountJa', () => {
  it('億・万の読みにする', () => {
    expect(readAmountJa('50000')).toBe('5万円')
    expect(readAmountJa('1,250,000')).toBe('125万円')
    expect(readAmountJa('12500')).toBe('1万2,500円')
    expect(readAmountJa('800')).toBe('800円')
    expect(readAmountJa('0')).toBe('0円')
    expect(readAmountJa('300000000')).toBe('3億円')
    expect(readAmountJa('100005000')).toBe('1億5,000円')
    expect(readAmountJa('△8000')).toBe('△8,000円')
    expect(readAmountJa('△000')).toBe('0円')
  })
  it('読めない入力は null', () => {
    expect(readAmountJa('')).toBeNull()
    expect(readAmountJa('12a')).toBeNull()
    expect(readAmountJa('△')).toBeNull()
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
  it('同じ側に同じ科目を分けて書くと、合計が合っていても不正解（本試験と同じ）', () => {
    const answer = {
      debit: expected.debit,
      credit: [
        { account: '当座預金', amount: 6000 },
        { account: '当座預金', amount: 500 },
      ],
    }
    expect(isCorrectEntry(answer, expected)).toBe(false)
    expect(duplicateAccounts(answer)).toEqual({ debit: [], credit: ['当座預金'] })
    expect(duplicateAccountsNote(answer)).toMatch('貸方の「当座預金」を2行以上に分けて')
    expect(duplicateAccountsNote(answer, expected)).toMatch('1行にまとめれば正解でした')
    // まとめても金額が違うときは「正解でした」と言わない
    const wrong = { ...answer, credit: [answer.credit[0], { account: '当座預金', amount: 400 }] }
    expect(duplicateAccountsNote(wrong, expected)).not.toMatch('正解でした')
  })
  it('借方と貸方に同じ科目が1回ずつなら重複ではない', () => {
    const entry = { debit: [{ account: '現金', amount: 100 }], credit: [{ account: '現金', amount: 100 }] }
    expect(duplicateAccounts(entry)).toEqual({ debit: [], credit: [] })
    expect(duplicateAccountsNote(entry)).toBeNull()
  })
  it('両側の重複をまとめて理由に出す', () => {
    const line = (account: string) => ({ account, amount: 1 })
    const entry = { debit: [line('仕入'), line('仕入'), line('仕入')], credit: [line('買掛金'), line('現金'), line('買掛金')] }
    expect(duplicateAccounts(entry)).toEqual({ debit: ['仕入'], credit: ['買掛金'] })
    expect(duplicateAccountsNote(entry)).toMatch(/^借方の「仕入」、貸方の「買掛金」を/)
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

describe('entryInputError', () => {
  const row = (account: string, amount: string) => ({ account, amount })
  const blank = row('', '')
  it('貸借が一致していればエラーなし（行の分け方は問わない）', () => {
    expect(entryInputError([row('旅費交通費', '4,000'), row('消耗品費', '2500'), blank], [row('当座預金', '6,500'), blank])).toBeNull()
  })
  it('何も入力していなければエラーなし', () => {
    expect(entryInputError([blank, blank], [blank, blank])).toBeNull()
  })
  it('借方合計と貸方合計が違えばエラー', () => {
    expect(entryInputError([row('旅費交通費', '4,000')], [row('当座預金', '6,500')])).toBe(
      '借方合計（4,000円）と貸方合計（6,500円）が一致していません。',
    )
    expect(entryInputError([row('旅費交通費', '4,000')], [blank])).toMatch('一致していません')
  })
  it('科目と金額がそろっていない行・数字でない金額はエラー', () => {
    expect(entryInputError([row('', '4,000')], [row('当座預金', '4,000')])).toMatch('勘定科目を選んでいない')
    expect(entryInputError([row('旅費交通費', '')], [blank])).toMatch('金額を入力していない')
    expect(entryInputError([row('旅費交通費', '4a')], [row('当座預金', '4a')])).toMatch('数字で入力')
  })
})
