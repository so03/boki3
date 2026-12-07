import { formatAmountInput } from '../../lib/journal'

/**
 * 金額の入力欄。数字キーボードを出し、入力を終えたら桁区切り（50,000）で表示し直す。
 * 入力中は整形しないので、カーソル位置が飛ばない。
 */
export function AmountInput({
  label,
  value,
  onChange,
  disabled = false,
  className = 'amount',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      className={className}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const formatted = formatAmountInput(e.target.value)
        if (formatted !== e.target.value) onChange(formatted)
      }}
    />
  )
}
