import { AmountInput } from '../drill/AmountInput'
import type { BlankCell, WorksheetResult } from '../../lib/worksheet'

function correctionText(b: BlankCell): string {
  switch (b.kind) {
    case 'number':
      return b.answer === 0 ? '（空欄）' : `${b.deduction ? '△' : ''}${b.answer.toLocaleString('ja-JP')}`
    case 'choice':
      return b.answer
    case 'check':
      return b.answer ? '✓' : '—'
  }
}

/** 解答欄1つ。採点後（result あり）は正誤と正解を表示し、入力を無効にする */
export function BlankField({
  blank: b,
  value,
  onChange,
  result,
  label = b.id,
}: {
  blank: BlankCell
  value: string | boolean | undefined
  onChange: (value: string | boolean) => void
  result: WorksheetResult | null
  /** 読み上げ用の名前 */
  label?: string
}) {
  const ok = result?.blankResults[b.id]
  const text = typeof value === 'string' ? value : ''
  return (
    <span className={`blank ${result ? (ok ? 'ok' : 'ng') : ''}`}>
      {b.kind === 'number' && <AmountInput deduction={b.deduction} label={label} disabled={!!result} value={text} onChange={onChange} />}
      {b.kind === 'choice' && (
        <select aria-label={label} disabled={!!result} value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {b.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
      {b.kind === 'check' && (
        <input type="checkbox" aria-label={label} disabled={!!result} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      )}
      {result && !ok && <span className="correction">{correctionText(b)}</span>}
    </span>
  )
}
