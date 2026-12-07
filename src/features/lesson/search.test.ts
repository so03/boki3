import { describe, expect, it } from 'vitest'
import { lessons } from '../../data/lessons'
import { searchLessons, splitQuery } from './search'

describe('searchLessons', () => {
  it('空の検索語では何も返さない', () => {
    expect(searchLessons('')).toEqual([])
    expect(searchLessons('　 ')).toEqual([])
  })

  it('全角空白でも区切る', () => {
    expect(splitQuery('現金　過不足 ')).toEqual(['現金', '過不足'])
  })

  it('本文の語句から章と見出しを見つける', () => {
    const hits = searchLessons('現金過不足')
    expect(hits.length).toBeGreaterThan(0)
    const hit = hits.find((h) => h.topicId === 'cash' && h.heading.includes('現金過不足'))
    expect(hit).toBeDefined()
    expect(hit!.snippet).toContain('現金過不足')
    expect(hit!.chapter).toBe(lessons.findIndex((l) => l.topicId === 'cash') + 1)
  })

  it('すべての検索語を含む見出しだけを返す', () => {
    for (const h of searchLessons('現金 雑損')) {
      expect(h.snippet.length).toBeGreaterThan(0)
    }
    expect(searchLessons('現金 存在しない語句ああああ')).toEqual([])
  })

  it('強調記号 ** は検索対象・抜粋に含めない', () => {
    expect(searchLessons('**')).toEqual([])
    for (const h of searchLessons('現金')) expect(h.snippet).not.toContain('**')
  })

  it('全角英数でも半角と同じように見つかる', () => {
    expect(searchLessons('ＣＢＴ').length).toBe(searchLessons('cbt').length)
  })

  it('件数の上限を守る', () => {
    expect(searchLessons('の', 5).length).toBe(5)
  })
})
