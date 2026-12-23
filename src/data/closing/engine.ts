/**
 * 第3問（決算）の問題を「決算整理前残高試算表＋決算整理仕訳」から組み立てる。
 * 解答の金額はすべてここで計算するので、手計算の誤りが入らない。
 */
import type { JournalEntry } from '../../lib/journal'
import type { BlankCell, Block, Cell, ClosingInfo, Worksheet } from '../../lib/worksheet'

export type AccountKind = 'asset' | 'contra' | 'liability' | 'equity' | 'revenue' | 'expense'

const KINDS: Record<AccountKind, string[]> = {
  asset: [
    '現金', '当座預金', '普通預金', '定期預金', '受取手形', '電子記録債権', '売掛金', 'クレジット売掛金', '繰越商品',
    '貯蔵品', '前払保険料', '前払家賃', '未収利息', '未収家賃', '貸付金', '未収入金', '前払金', '仮払金',
    '仮払法人税等', '仮払消費税', '現金過不足', '建物', '備品', '車両運搬具', '土地', '差入保証金',
  ],
  contra: ['貸倒引当金', '建物減価償却累計額', '備品減価償却累計額', '車両運搬具減価償却累計額'],
  liability: [
    '支払手形', '電子記録債務', '買掛金', '当座借越', '借入金', '未払金', '前受金', '仮受金', '所得税預り金',
    '社会保険料預り金', '未払家賃', '未払利息', '未払給料', '前受手数料', '前受家賃', '仮受消費税', '未払消費税',
    '未払法人税等',
  ],
  equity: ['資本金', '利益準備金', '繰越利益剰余金'],
  revenue: ['売上', '受取手数料', '受取家賃', '受取利息', '雑益', '貸倒引当金戻入', '固定資産売却益'],
  expense: [
    '仕入', '給料', '法定福利費', '支払家賃', '保険料', '通信費', '水道光熱費', '旅費交通費', '広告宣伝費',
    '消耗品費', '修繕費', '支払手数料', '租税公課', '貸倒引当金繰入', '減価償却費', '支払利息', '雑損',
    '法人税、住民税及び事業税',
  ],
}
const KIND_ORDER: AccountKind[] = ['asset', 'contra', 'liability', 'equity', 'revenue', 'expense']

export function kindOf(account: string): AccountKind {
  for (const k of KIND_ORDER) if (KINDS[k].includes(account)) return k
  throw new Error(`勘定科目の区分が未登録: ${account}`)
}

/** 勘定科目の並び順（区分→区分内の登録順） */
function orderOf(account: string): number {
  const k = kindOf(account)
  return KIND_ORDER.indexOf(k) * 1000 + KINDS[k].indexOf(account)
}

export interface Adjustment {
  text: string
  entry: JournalEntry
  /** 解説（計算過程） */
  note: string
}

export interface ClosingDataset {
  period: string
  /** 決算日（例: X2年3月31日） */
  closingDate: string
  /** [勘定科目, 借方残高, 貸方残高]（どちらか一方は null） */
  preTB: [string, number | null, number | null][]
  adjustments: Adjustment[]
}

export interface ClosingResult {
  /** 決算整理後の残高（借方残高は正、貸方残高は負） */
  balance: Map<string, number>
  /** 修正記入の借方・貸方合計 */
  adjDebit: Map<string, number>
  adjCredit: Map<string, number>
  /** 精算表・後T/Bに出す勘定科目（前T/B順→追加科目は区分順） */
  accounts: string[]
  revenue: number
  expense: number
  netIncome: number
}

const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v)

export function computeClosing(ds: ClosingDataset): ClosingResult {
  const balance = new Map<string, number>()
  for (const [a, d, c] of ds.preTB) {
    kindOf(a)
    add(balance, a, (d ?? 0) - (c ?? 0))
  }
  const adjDebit = new Map<string, number>()
  const adjCredit = new Map<string, number>()
  for (const { entry } of ds.adjustments) {
    for (const l of entry.debit) {
      add(balance, l.account, l.amount)
      add(adjDebit, l.account, l.amount)
    }
    for (const l of entry.credit) {
      add(balance, l.account, -l.amount)
      add(adjCredit, l.account, l.amount)
    }
  }
  const pre = ds.preTB.map(([a]) => a)
  const added = [...new Set([...adjDebit.keys(), ...adjCredit.keys()])]
    .filter((a) => !pre.includes(a))
    .sort((a, b) => orderOf(a) - orderOf(b))
  let revenue = 0
  let expense = 0
  for (const [a, v] of balance) {
    const k = kindOf(a)
    if (k === 'revenue') revenue += -v
    if (k === 'expense') expense += v
  }
  return { balance, adjDebit, adjCredit, accounts: [...pre, ...added], revenue, expense, netIncome: revenue - expense }
}

// ---------------------------------------------------------------------------
// 問題の組み立て
// ---------------------------------------------------------------------------

const yen = (n: number) => n.toLocaleString('ja-JP')

function preTBBlock(ds: ClosingDataset): Block {
  const d = ds.preTB.reduce((s, r) => s + (r[1] ?? 0), 0)
  const c = ds.preTB.reduce((s, r) => s + (r[2] ?? 0), 0)
  return {
    type: 'table',
    caption: `決算整理前残高試算表（${ds.closingDate}）`,
    header: ['借方', '勘定科目', '貸方'],
    rows: [...ds.preTB.map(([a, dr, cr]): Cell[] => [dr, a, cr]), [d, '合計', c]],
  }
}

function adjustmentsBlock(ds: ClosingDataset): Block {
  return { type: 'list', items: ds.adjustments.map((a, i) => `${i + 1}. ${a.text}`) }
}

function explanation(ds: ClosingDataset, r: ClosingResult): string[] {
  const entry = (e: JournalEntry) =>
    `${e.debit.map((l) => `${l.account} ${yen(l.amount)}`).join('・')}／${e.credit.map((l) => `${l.account} ${yen(l.amount)}`).join('・')}`
  return [
    ...ds.adjustments.map((a, i) => `${i + 1}. ${entry(a.entry)}　${a.note}`),
    `当期純利益＝収益 ${yen(r.revenue)} − 費用 ${yen(r.expense)} ＝ ${yen(r.netIncome)}`,
  ]
}

const num = (id: string, answer: number, group?: string): BlankCell => ({ id, kind: 'number', answer, group })
/** 決算整理後残高がそのまま答えになる欄 */
const fromBalance = (id: string, answer: number, source: string): BlankCell => ({ id, kind: 'number', answer, source })
const calculated = (id: string, answer: number, calc: 'total' | 'netIncome'): BlankCell => ({ id, kind: 'number', answer, calc })

function closingInfo(form: ClosingInfo['form'], ds: ClosingDataset, r: ClosingResult): ClosingInfo {
  return {
    form,
    period: ds.period,
    preTB: ds.preTB,
    adjustments: ds.adjustments,
    accounts: [...r.accounts].sort((a, b) => orderOf(a) - orderOf(b)),
  }
}

/** 控除額の欄（「△8,000」「-8000」と書いても正解にする） */
const deduction = (id: string, answer: number): BlankCell => ({ id, kind: 'number', answer, deduction: true })

interface Meta {
  id: string
  title: string
  topicId: string
}

/** 決算整理後残高試算表。金額が変わった科目と新しい科目、合計、当期純利益が空欄。 */
export function buildAdjustedTB(ds: ClosingDataset, meta: Meta): Worksheet {
  const r = computeClosing(ds)
  const pre = new Map(ds.preTB.map(([a, d, c]) => [a, (d ?? 0) - (c ?? 0)]))
  // 後T/Bは 資産→負債→純資産→収益→費用 の順に並べる
  const accounts = r.accounts.filter((a) => r.balance.get(a) !== 0).sort((a, b) => orderOf(a) - orderOf(b))
  const rows: Cell[][] = accounts.map((a) => {
    const v = r.balance.get(a)!
    const cell: Cell = pre.get(a) === v ? Math.abs(v) : fromBalance(`atb-${a}`, Math.abs(v), a)
    return v > 0 ? [cell, a, null] : [null, a, cell]
  })
  const total = accounts.reduce((s, a) => s + Math.max(0, r.balance.get(a)!), 0)
  rows.push([calculated('atb-合計借', total, 'total'), '合計', calculated('atb-合計貸', total, 'total')])
  return {
    id: meta.id,
    part: '第3問',
    topicId: meta.topicId,
    title: meta.title,
    maxScore: 35,
    blocks: [
      { type: 'text', text: `次の資料にもとづいて、決算整理後残高試算表の空欄を埋めなさい（会計期間は ${ds.period}）。` },
      preTBBlock(ds),
      adjustmentsBlock(ds),
      { type: 'table', caption: `決算整理後残高試算表（${ds.closingDate}）`, header: ['借方', '勘定科目', '貸方'], rows },
      { type: 'text', text: '当期純利益の金額を答えなさい。' },
      { type: 'table', header: ['項目', '金額'], rows: [['当期純利益', calculated('atb-純利益', r.netIncome, 'netIncome')]] },
    ],
    explanation: explanation(ds, r),
    closing: closingInfo('adjustedTB', ds, r),
  }
}

/** 精算表。試算表欄以外のすべての欄が入力欄（金額がない欄は空欄のまま）。1行単位で採点。 */
export function buildWorksheet8(ds: ClosingDataset, meta: Meta): Worksheet {
  const r = computeClosing(ds)
  const preMap = new Map(ds.preTB.map(([a, d, c]) => [a, [d, c] as const]))
  const cols = { ad: 0, ac: 0, pd: 0, pc: 0, bd: 0, bc: 0, td: 0, tc: 0 }
  const rows: Cell[][] = r.accounts.map((a, i) => {
    const g = `ws-row${i}`
    const [td, tc] = preMap.get(a) ?? [null, null]
    const ad = r.adjDebit.get(a) ?? 0
    const ac = r.adjCredit.get(a) ?? 0
    const v = r.balance.get(a)!
    const k = kindOf(a)
    const isPL = k === 'revenue' || k === 'expense'
    const pd = isPL && v > 0 ? v : 0
    const pc = isPL && v < 0 ? -v : 0
    const bd = !isPL && v > 0 ? v : 0
    const bc = !isPL && v < 0 ? -v : 0
    cols.td += td ?? 0
    cols.tc += tc ?? 0
    cols.ad += ad
    cols.ac += ac
    cols.pd += pd
    cols.pc += pc
    cols.bd += bd
    cols.bc += bc
    return [
      a,
      td,
      tc,
      num(`${g}-ad`, ad, g),
      num(`${g}-ac`, ac, g),
      num(`${g}-pd`, pd, g),
      num(`${g}-pc`, pc, g),
      num(`${g}-bd`, bd, g),
      num(`${g}-bc`, bc, g),
    ]
  })
  const ni = r.netIncome
  rows.push([
    ni >= 0 ? '当期純利益' : '当期純損失',
    null,
    null,
    null,
    null,
    num('ws-ni-pd', ni >= 0 ? ni : 0, 'ws-ni'),
    num('ws-ni-pc', ni < 0 ? -ni : 0, 'ws-ni'),
    num('ws-ni-bd', ni < 0 ? -ni : 0, 'ws-ni'),
    num('ws-ni-bc', ni >= 0 ? ni : 0, 'ws-ni'),
  ])
  const pdT = cols.pd + Math.max(0, ni)
  const pcT = cols.pc + Math.max(0, -ni)
  const bdT = cols.bd + Math.max(0, -ni)
  const bcT = cols.bc + Math.max(0, ni)
  rows.push([
    '合計',
    cols.td,
    cols.tc,
    num('ws-t-ad', cols.ad, 'ws-t'),
    num('ws-t-ac', cols.ac, 'ws-t'),
    num('ws-t-pd', pdT, 'ws-t'),
    num('ws-t-pc', pcT, 'ws-t'),
    num('ws-t-bd', bdT, 'ws-t'),
    num('ws-t-bc', bcT, 'ws-t'),
  ])
  return {
    id: meta.id,
    part: '第3問',
    topicId: meta.topicId,
    title: meta.title,
    maxScore: 35,
    blocks: [
      {
        type: 'text',
        text: `次の決算整理事項にもとづいて、精算表を完成させなさい（会計期間は ${ds.period}）。金額が入らない欄は空欄のままにする。各行の記入がすべて正しい場合に正解とする。`,
      },
      adjustmentsBlock(ds),
      {
        type: 'table',
        caption: '精算表',
        header: ['勘定科目', '試算表 借方', '試算表 貸方', '修正 借方', '修正 貸方', '損益 借方', '損益 貸方', '貸借 借方', '貸借 貸方'],
        rows,
      },
    ],
    explanation: explanation(ds, r),
    closing: closingInfo('worksheet8', ds, r),
  }
}

/** 貸借対照表の表示科目への集約 */
const BS_GROUP: Record<string, string> = {
  繰越商品: '商品',
  前払保険料: '前払費用',
  前払家賃: '前払費用',
  未収利息: '未収収益',
  未収家賃: '未収収益',
  未払家賃: '未払費用',
  未払利息: '未払費用',
  未払給料: '未払費用',
  前受手数料: '前受収益',
  前受家賃: '前受収益',
  当座借越: '借入金',
  借入金: '借入金',
}

/** 貸借対照表の表示順（流動→固定、負債→純資産） */
const BS_ORDER = [
  '現金', '当座預金', '普通預金', '定期預金', '受取手形', '電子記録債権', '売掛金', 'クレジット売掛金', '商品', '貯蔵品',
  '前払費用', '未収収益', '貸付金', '未収入金', '前払金', '建物', '備品', '車両運搬具', '土地', '差入保証金',
  '支払手形', '電子記録債務', '買掛金', '借入金', '未払金', '未払費用', '前受金', '前受収益', '所得税預り金',
  '社会保険料預り金', '未払消費税', '未払法人税等', '資本金', '利益準備金', '繰越利益剰余金',
]
const bsOrder = (a: string) => {
  const i = BS_ORDER.indexOf(BS_GROUP[a] ?? a)
  return i === -1 ? BS_ORDER.length : i
}
const CONTRA_OF: Record<string, string> = {
  貸倒引当金: '売掛金',
  建物減価償却累計額: '建物',
  備品減価償却累計額: '備品',
  車両運搬具減価償却累計額: '車両運搬具',
}
const PL_NAME: Record<string, string> = { 仕入: '売上原価', 売上: '売上高' }

/** 損益計算書と貸借対照表。貸倒引当金は売掛金だけに設定している資料を前提とする。 */
export function buildStatements(ds: ClosingDataset, meta: Meta): Worksheet {
  const r = computeClosing(ds)
  if (r.netIncome < 0) throw new Error('buildStatements は当期純利益の資料だけに対応')
  if (['受取手形', '電子記録債権'].some((a) => (r.balance.get(a) ?? 0) !== 0) && r.balance.has('貸倒引当金')) {
    throw new Error('buildStatements の貸倒引当金は売掛金だけに設定した資料に対応')
  }
  const pre = new Map(ds.preTB.map(([a, d, c]) => [a, (d ?? 0) - (c ?? 0)]))
  const changed = (a: string) => pre.get(a) !== r.balance.get(a)
  const live = r.accounts.filter((a) => (r.balance.get(a) ?? 0) !== 0)
  // 繰越利益剰余金は整理前が0（または前T/Bにない）でも、当期純利益が加わるので貸借対照表に必ず載せる
  const RE = '繰越利益剰余金'
  const bsLive = [...live, ...(live.includes(RE) ? [] : [RE])].sort((a, b) => bsOrder(a) - bsOrder(b))

  // 損益計算書
  const expenses = live.filter((a) => kindOf(a) === 'expense')
  const revenues = live.filter((a) => kindOf(a) === 'revenue')
  const plCell = (a: string): Cell => {
    const v = Math.abs(r.balance.get(a)!)
    if (!changed(a)) return v
    // 表示科目が勘定科目と違うもの（売上原価・売上高）は、読み替えも問われるので残高を示さない
    return PL_NAME[a] ? num(`pl-${a}`, v) : fromBalance(`pl-${a}`, v, a)
  }
  const left: [Cell, Cell][] = expenses.map((a) => [PL_NAME[a] ?? a, plCell(a)])
  left.push(['当期純利益', calculated('pl-純利益', r.netIncome, 'netIncome')])
  const right: [Cell, Cell][] = revenues.map((a) => [PL_NAME[a] ?? a, plCell(a)])
  const plRows: Cell[][] = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [
    ...(left[i] ?? [null, null]),
    ...(right[i] ?? [null, null]),
  ])
  plRows.push([null, calculated('pl-合計借', r.revenue, 'total'), null, calculated('pl-合計貸', r.revenue, 'total')])

  // 貸借対照表
  const assets: [Cell, Cell][] = []
  const groupSum = new Map<string, number>()
  for (const a of live) {
    const k = kindOf(a)
    if (k !== 'asset') continue
    const g = BS_GROUP[a]
    if (g) add(groupSum, g, r.balance.get(a)!)
  }
  const shown = new Set<string>()
  for (const a of bsLive) {
    if (kindOf(a) !== 'asset') continue
    const v = r.balance.get(a)!
    const g = BS_GROUP[a]
    if (g) {
      if (shown.has(g)) continue
      shown.add(g)
      assets.push([g, num(`bs-${g}`, groupSum.get(g)!)])
      continue
    }
    const contra = Object.entries(CONTRA_OF).find(([, base]) => base === a)?.[0]
    const cv = contra ? -(r.balance.get(contra) ?? 0) : 0
    if (contra && cv > 0) {
      assets.push([`${a}　${yen(v)}　${contra === '貸倒引当金' ? '貸倒引当金' : '減価償却累計額'} △`, deduction(`bs-${contra}`, cv)])
      assets.push([`（${a}の純額）`, num(`bs-${a}純額`, v - cv)])
    } else {
      assets.push([a, changed(a) ? fromBalance(`bs-${a}`, v, a) : v])
    }
  }
  const liabEq: [Cell, Cell][] = []
  const lgroup = new Map<string, number>()
  for (const a of live) if (kindOf(a) === 'liability' && BS_GROUP[a]) add(lgroup, BS_GROUP[a], -r.balance.get(a)!)
  const lshown = new Set<string>()
  for (const a of bsLive) {
    const k = kindOf(a)
    if (k !== 'liability' && k !== 'equity') continue
    const v = -(r.balance.get(a) ?? 0)
    const g = BS_GROUP[a]
    if (g) {
      if (lshown.has(g)) continue
      lshown.add(g)
      liabEq.push([g, num(`bs-${g}`, lgroup.get(g)!)])
    } else if (a === '繰越利益剰余金') {
      liabEq.push([a, num('bs-繰越利益剰余金', v + r.netIncome)])
    } else {
      liabEq.push([a, changed(a) ? fromBalance(`bs-${a}`, v, a) : v])
    }
  }
  const assetTotal = live
    .filter((a) => kindOf(a) === 'asset' || kindOf(a) === 'contra')
    .reduce((s, a) => s + r.balance.get(a)!, 0)
  const bsRows: Cell[][] = Array.from({ length: Math.max(assets.length, liabEq.length) }, (_, i) => [
    ...(assets[i] ?? [null, null]),
    ...(liabEq[i] ?? [null, null]),
  ])
  bsRows.push(['合計', calculated('bs-資産合計', assetTotal, 'total'), '合計', calculated('bs-負債純資産合計', assetTotal, 'total')])

  return {
    id: meta.id,
    part: '第3問',
    topicId: meta.topicId,
    title: meta.title,
    maxScore: 35,
    blocks: [
      { type: 'text', text: `次の資料にもとづいて、損益計算書と貸借対照表の空欄を埋めなさい（会計期間は ${ds.period}）。` },
      preTBBlock(ds),
      adjustmentsBlock(ds),
      { type: 'table', caption: `損益計算書（${ds.period}）`, header: ['費用', '金額', '収益', '金額'], rows: plRows },
      { type: 'text', text: '貸借対照表の「△」の欄には控除する金額を記入する（合計には純額だけを含める）。' },
      { type: 'table', caption: `貸借対照表（${ds.closingDate}）`, header: ['資産', '金額', '負債・純資産', '金額'], rows: bsRows },
    ],
    explanation: [
      '損益計算書では「仕入」は「売上原価」、「売上」は「売上高」と表示する。',
      '貸借対照表では「繰越商品」は「商品」、前払○○は「前払費用」、未払○○は「未払費用」、前受○○は「前受収益」、未収○○は「未収収益」とまとめて表示する。',
      '繰越利益剰余金は決算整理前の残高に当期純利益を加えた額。',
      '当座借越は貸借対照表では「借入金」に含めて表示する。',
      ...explanation(ds, r),
    ],
    closing: closingInfo('statements', ds, r),
  }
}
