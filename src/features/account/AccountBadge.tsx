import { accountCategory, CATEGORY_LABEL, type AccountCategory } from '../../data/accounts'

/** 区分のラベル（資産・負債・純資産・収益・費用を5色で色分け） */
export function CategoryBadge({ category, contra }: { category: AccountCategory; contra?: boolean }) {
  const label = contra ? `${CATEGORY_LABEL[category]}のマイナス` : CATEGORY_LABEL[category]
  return <span className={`cat-badge cat-${category}${contra ? ' contra' : ''}`}>{label}</span>
}

/** 勘定科目名＋区分のラベル。区分のない科目は名前だけ */
export function AccountName({ name }: { name: string }) {
  const info = accountCategory(name)
  return (
    <>
      {name}
      {info && (
        <>
          {' '}
          <CategoryBadge category={info.category} contra={info.contra} />
        </>
      )}
    </>
  )
}
