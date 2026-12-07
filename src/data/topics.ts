/** 本試験での主な出題箇所 */
export type ExamPart = '第1問' | '第2問' | '第3問'

export interface Topic {
  id: string
  name: string
  /** 学習内容の要点 */
  summary: string
  /** 学習量の相対的な重み（計画の日数配分に使う） */
  weight: number
  parts: ExamPart[]
}

/**
 * 論点マスタ（2026年度＝2027年3月までの試験に適用される出題区分に基づく）。
 * 2027年4月以降は手形の削除・定率法の追加などの改定があるため要見直し。
 * 並び順がそのまま学習順になる。
 */
export const topics: Topic[] = [
  {
    id: 'basics',
    name: '簿記の基本と仕訳のルール',
    summary: '資産・負債・純資産・収益・費用の5要素、借方/貸方、仕訳から転記・試算表までの流れ',
    weight: 2,
    parts: ['第1問'],
  },
  {
    id: 'cash',
    name: '現金・預金',
    summary: '通貨代用証券、現金過不足、普通預金・当座預金、当座借越、小口現金',
    weight: 3,
    parts: ['第1問', '第2問'],
  },
  {
    id: 'merchandise',
    name: '商品売買',
    summary: '三分法、返品、仕入諸掛・発送費、前払金・前受金、クレジット売掛金、受取商品券',
    weight: 3,
    parts: ['第1問', '第2問'],
  },
  {
    id: 'receivables',
    name: '掛取引・手形・電子記録債権',
    summary: '売掛金・買掛金、約束手形、電子記録債権・債務、貸倒れ',
    weight: 2,
    parts: ['第1問'],
  },
  {
    id: 'other-claims',
    name: 'その他の債権・債務',
    summary: '貸付金・借入金、手形貸付金・借入金、未収入金・未払金、仮払金・仮受金、立替金・預り金、差入保証金',
    weight: 3,
    parts: ['第1問'],
  },
  {
    id: 'fixed-assets',
    name: '有形固定資産',
    summary: '取得原価（付随費用）、減価償却（定額法・間接法）、売却、月割計算',
    weight: 2,
    parts: ['第1問', '第3問'],
  },
  {
    id: 'equity-tax',
    name: '株式会社の純資産と税金',
    summary: '株式の発行、剰余金の配当と処分、法人税等、消費税（税抜方式）、租税公課',
    weight: 2,
    parts: ['第1問', '第3問'],
  },
  {
    id: 'revenue-expense',
    name: '収益・費用の諸取引',
    summary: '受取家賃・支払家賃、支払手数料、通信費などの費用、収益の計上',
    weight: 1,
    parts: ['第1問'],
  },
  {
    id: 'vouchers-books',
    name: '伝票・証ひょう・補助簿',
    summary: '入金・出金・振替伝票、仕訳日計表、証ひょうからの仕訳、補助簿の選択、勘定記入',
    weight: 3,
    parts: ['第1問', '第2問'],
  },
  {
    id: 'trial-balance',
    name: '試算表',
    summary: '合計試算表・残高試算表、月中取引からの試算表作成',
    weight: 2,
    parts: ['第3問'],
  },
  {
    id: 'closing',
    name: '決算整理',
    summary: '売上原価の算定、貸倒引当金、減価償却、経過勘定（前払・前受・未払・未収）、貯蔵品、当座借越、法人税等',
    weight: 4,
    parts: ['第1問', '第3問'],
  },
  {
    id: 'statements',
    name: '精算表・財務諸表・帳簿の締切',
    summary: '精算表、損益計算書・貸借対照表、決算整理後残高試算表、損益勘定と繰越利益剰余金への振替',
    weight: 4,
    parts: ['第2問', '第3問'],
  },
]

export function findTopic(id: string): Topic | undefined {
  return topics.find((t) => t.id === id)
}
