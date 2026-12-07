/**
 * 端末ごとの解答回数。各端末は自分の回数だけを増やすので、同期のときは端末ごとに多い方を採り、合計すれば
 * 両方の端末で解いた回数がどちらも失われない。
 */
export interface Counts {
  attempts: number
  correct?: number
}
export type DeviceCounts = Record<string, Counts>

/** 端末ごとの回数を持たない（以前の版で保存した）記録の回数をまとめて入れておく枠 */
export const LEGACY_DEVICE = '_'

export function countsOf(r: { attempts: number; correct?: number; byDevice?: DeviceCounts } | undefined): DeviceCounts {
  if (!r) return {}
  if (r.byDevice) return r.byDevice
  return { [LEGACY_DEVICE]: r.correct === undefined ? { attempts: r.attempts } : { attempts: r.attempts, correct: r.correct } }
}

export function addCount(counts: DeviceCounts, device: string, correct?: boolean): DeviceCounts {
  const prev = counts[device] ?? { attempts: 0, ...(correct === undefined ? {} : { correct: 0 }) }
  return {
    ...counts,
    [device]: {
      attempts: prev.attempts + 1,
      ...(correct === undefined ? {} : { correct: (prev.correct ?? 0) + (correct ? 1 : 0) }),
    },
  }
}

/** 端末ごとに回数の多い方を採る */
export function mergeCounts(a: DeviceCounts, b: DeviceCounts): DeviceCounts {
  const out: DeviceCounts = {}
  for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[d]
    const y = b[d]
    if (!x || !y) out[d] = (x ?? y)!
    else if (x.attempts !== y.attempts) out[d] = x.attempts > y.attempts ? x : y
    else out[d] = (x.correct ?? 0) >= (y.correct ?? 0) ? x : y
  }
  return out
}

/**
 * 2つの記録の端末ごとの回数を合わせる。
 * 片方だけが以前の版の記録（端末ごとの回数なし）のときは、古い版のアプリがもう片方の記録に回数を足したものかもしれない。
 * その場合に二重に数えないよう、以前の版の合計から他の端末の分を引いた残りを「以前の版の枠」の回数とする。
 * 古い版のアプリを開いたままの端末と新しい版の端末で、同期前に同じ問題を解いたときだけは、少ない方の回数が数えられない
 * （どちらに含まれる回数か区別できないため、多めに数えるより少なめを選ぶ）。新しい版に揃えば起きない。
 */
export function mergeRecordCounts(
  x: { attempts: number; correct?: number; byDevice?: DeviceCounts },
  y: { attempts: number; correct?: number; byDevice?: DeviceCounts },
): DeviceCounts {
  if (!x.byDevice === !y.byDevice) return mergeCounts(countsOf(x), countsOf(y))
  const [legacy, counted] = x.byDevice ? [y, x.byDevice] : [x, y.byDevice!]
  const total = totalCounts(counted)
  const base = counted[LEGACY_DEVICE]
  const others = { attempts: total.attempts - (base?.attempts ?? 0), correct: total.correct - (base?.correct ?? 0) }
  const attempts = Math.max(base?.attempts ?? 0, legacy.attempts - others.attempts)
  const merged: Counts =
    legacy.correct === undefined && base?.correct === undefined
      ? { attempts }
      : { attempts, correct: Math.min(attempts, Math.max(base?.correct ?? 0, (legacy.correct ?? 0) - others.correct)) }
  return attempts > 0 ? { ...counted, [LEGACY_DEVICE]: merged } : counted
}

export function totalCounts(counts: DeviceCounts): { attempts: number; correct: number } {
  let attempts = 0
  let correct = 0
  for (const c of Object.values(counts)) {
    attempts += c.attempts
    correct += c.correct ?? 0
  }
  return { attempts, correct }
}
