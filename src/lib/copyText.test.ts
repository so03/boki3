import { describe, expect, it } from 'vitest'
import { journalQuestions } from '../data/journalQuestions'
import { worksheets } from '../data/worksheets'
import { journalCopyText, worksheetCopyText } from './copyText'
import { collectBlanks, type Worksheet } from './worksheet'

const ws: Worksheet = {
  id: 't',
  part: '第2問',
  topicId: 'basics',
  title: '勘定記入',
  maxScore: 10,
  explanation: ['保険料は月割りで計算する'],
  blocks: [
    { type: 'text', text: '次の空欄を埋めなさい。' },
    {
      type: 'table',
      caption: '保険料',
      header: ['日付', '摘要', '金額'],
      rows: [
        ['4/1', { id: 'c', kind: 'choice', answer: '現金', options: ['現金', '損益'] }, { id: 'n', kind: 'number', answer: 12000 }],
        ['3/31', '次期|繰越', { id: 'd', kind: 'number', answer: 3000, deduction: true }],
      ],
    },
    { type: 'cloze', parts: ['残高は（', { id: 's', kind: 'choice', answer: '損益', options: ['損益', '残高'] }, '）勘定へ'] },
  ],
}

describe('journalCopyText', () => {
  const q = journalQuestions[0]
  it('問題・選択肢・正解・解説を含む', () => {
    const t = journalCopyText(q)
    expect(t).toContain(q.text)
    expect(t).toContain(q.explanation)
    expect(t).toContain(`（借方）${q.answer.debit[0].account} ${q.answer.debit[0].amount.toLocaleString('ja-JP')}`)
    expect(t).not.toContain('私の解答')
  })
  it('自分の解答を正誤つきで含む', () => {
    const row = (account: string, amount: string) => ({ account, amount })
    const t = journalCopyText(q, {
      draft: { debit: [row('現金', '1000'), row('', ''), row('', '50,000')], credit: [row('売上', 'abc')] },
      correct: false,
    })
    expect(t).toContain('【私の解答】（不正解）')
    expect(t).toContain('（借方）現金 1,000、（科目未選択） 50,000')
    expect(t).toContain('（貸方）売上 （金額未入力）')
  })
  it('未記入なら未記入と書く', () => {
    const t = journalCopyText(q, { draft: { debit: [], credit: [] }, correct: false })
    expect(t).toContain('（未記入）')
  })
})

describe('worksheetCopyText', () => {
  it('表を Markdown にし、空欄に番号を振る', () => {
    const t = worksheetCopyText(ws)
    expect(t).toContain('【問題】第2問：勘定記入（10点）')
    expect(t).toContain('〈保険料〉')
    expect(t).toContain('| 日付 | 摘要 | 金額 |')
    expect(t).toContain('| 4/1 | ［1］ | ［2］ |')
    expect(t).toContain('| 3/31 | 次期｜繰越 | ［3］ |')
    expect(t).toContain('残高は（［4］（選択肢：損益／残高））勘定へ')
    expect(t).toContain('［1］ 正解：現金（選択肢：現金／損益）')
    expect(t).toContain('［2］ 正解：12,000')
    expect(t).toContain('［3］ 正解：△3,000')
    expect(t).toContain('［4］ 正解：損益\n')
    expect(t).toContain('・保険料は月割りで計算する')
  })
  it('自分の解答と正誤・点数を並べる', () => {
    const t = worksheetCopyText(ws, { c: '現金', n: '10000', d: '△3000' }, 5)
    expect(t).toContain('【正解と私の解答】（5 / 10点）')
    expect(t).toContain('［1］ 正解：現金（選択肢：現金／損益） ／ 私の解答：現金 ○')
    expect(t).toContain('［2］ 正解：12,000 ／ 私の解答：10,000 ×')
    expect(t).toContain('［3］ 正解：△3,000 ／ 私の解答：△3,000 ○')
    expect(t).toContain('［4］ 正解：損益 ／ 私の解答：（未記入） ×')
  })
  it('収録している全問題で、すべての空欄に番号と正解が出る', () => {
    for (const w of worksheets) {
      const t = worksheetCopyText(w)
      collectBlanks(w).forEach((_, i) => expect(t).toContain(`［${i + 1}］ 正解：`))
      expect(t).not.toContain('undefined')
      expect(t).not.toContain('[object')
    }
  })
})
