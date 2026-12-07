/** 仕訳例の1行: [勘定科目, 金額] */
export type EntryRow = [account: string, amount: number]

/**
 * 教科書の本文ブロック。
 * 文章中の **太字** は強調として表示される。
 */
export type LessonBlock =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  /** 仕訳例。借方・貸方の合計は一致させる（テストで検査） */
  | { kind: 'entry'; caption?: string; debit: EntryRow[]; credit: EntryRow[]; note?: string }
  | { kind: 'table'; caption?: string; head: string[]; rows: string[][] }
  /** 試験で問われやすいポイント */
  | { kind: 'point'; text: string }
  /** 間違えやすいところ */
  | { kind: 'caution'; text: string }

export interface LessonSection {
  heading: string
  blocks: LessonBlock[]
}

/** 理解度チェック（答えは折りたたみで表示） */
export interface LessonCheck {
  q: string
  a: string
}

/** 論点ごとの教科書（topics.ts の論点と1対1） */
export interface Lesson {
  topicId: string
  /** この論点で学ぶこと（導入） */
  intro: string
  sections: LessonSection[]
  /** まとめ（覚えること） */
  summary: string[]
  checks: LessonCheck[]
}
