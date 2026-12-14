/**
 * 勘定科目の区分（資産・負債・純資産・収益・費用）。
 * 教科書の仕訳例・表、問題の解答で、科目名の横に区分のラベルを出すのに使う。
 */

export type AccountCategory = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

export interface AccountCategoryInfo {
  category: AccountCategory
  /** 貸倒引当金・減価償却累計額など、資産のマイナスを表す科目（評価勘定） */
  contra?: true
}

export const CATEGORY_LABEL: Record<AccountCategory, string> = {
  asset: '資産',
  liability: '負債',
  equity: '純資産',
  revenue: '収益',
  expense: '費用',
}

export const CATEGORY_ORDER: AccountCategory[] = ['asset', 'liability', 'equity', 'revenue', 'expense']

const ACCOUNTS: Record<AccountCategory, string[]> = {
  asset: [
    '現金', '小口現金', '当座預金', '普通預金', '定期預金', '受取手形', '電子記録債権', '売掛金', 'クレジット売掛金',
    '受取商品券', '繰越商品', '貯蔵品', '消耗品', '前払金', '立替金', '従業員立替金', '貸付金', '手形貸付金',
    '従業員貸付金', '役員貸付金', '未収入金', '仮払金', '仮払法人税等', '仮払消費税', '差入保証金', '前払費用',
    '前払保険料', '前払家賃', '前払地代', '前払利息', '前払給料', '未収収益', '未収利息', '未収家賃', '未収地代',
    '未収手数料', '建物', '備品', '車両運搬具', '土地',
  ],
  liability: [
    '支払手形', '電子記録債務', '買掛金', '当座借越', '借入金', '手形借入金', '役員借入金', '未払金', '前受金',
    '仮受金', '預り金', '所得税預り金', '社会保険料預り金', '従業員預り金', '仮受消費税', '未払消費税',
    '未払法人税等', '未払配当金', '未払費用', '未払利息', '未払家賃', '未払地代', '未払給料', '未払保険料',
    '前受収益', '前受家賃', '前受地代', '前受利息', '前受手数料',
  ],
  equity: ['資本金', '利益準備金', '繰越利益剰余金'],
  revenue: [
    '売上', '受取手数料', '受取家賃', '受取地代', '受取利息', '雑益', '雑収入', '貸倒引当金戻入', '償却債権取立益',
    '固定資産売却益',
  ],
  expense: [
    '仕入', '売上原価', '発送費', '給料', '法定福利費', '支払家賃', '支払地代', '保険料', '通信費', '水道光熱費',
    '旅費交通費', '広告宣伝費', '消耗品費', '修繕費', '支払手数料', '租税公課', '保管費', '雑費', '貸倒損失',
    '貸倒引当金繰入', '減価償却費', '支払利息', '雑損', '固定資産売却損', '法人税、住民税及び事業税',
  ],
}

/** 資産のマイナスを表す科目（評価勘定） */
const CONTRA_ASSETS = ['貸倒引当金', '減価償却累計額', '建物減価償却累計額', '備品減価償却累計額', '車両運搬具減価償却累計額']

/**
 * どの区分にも入らない科目（区分ラベルを出さない）。
 * 現金過不足は原因が分かるまでの一時的な科目、損益は決算で収益・費用を集める科目。
 */
export const UNCATEGORIZED_ACCOUNTS = ['現金過不足', '損益', '当期純利益', '当期純損失']

const MAP = new Map<string, AccountCategoryInfo>()
for (const c of CATEGORY_ORDER) for (const a of ACCOUNTS[c]) MAP.set(a, { category: c })
for (const a of CONTRA_ASSETS) MAP.set(a, { category: 'asset', contra: true })

/** 口座別の預金（「普通預金A銀行」など）は元の科目の区分を使う */
const BANK_SUFFIX = /^(当座預金|普通預金|定期預金|当座借越)(.+銀行.*)$/

/** 勘定科目の区分。登録のない科目・区分のない科目は undefined */
export function accountCategory(account: string): AccountCategoryInfo | undefined {
  const name = account.trim()
  const hit = MAP.get(name)
  if (hit) return hit
  const bank = BANK_SUFFIX.exec(name)
  if (bank) return MAP.get(bank[1])
  return undefined
}

/** 区分名（「資産」など）から区分を引く。表の「区分」列の表示に使う */
export function categoryFromLabel(label: string): AccountCategory | undefined {
  return CATEGORY_ORDER.find((c) => CATEGORY_LABEL[c] === label.trim())
}
