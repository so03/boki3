/** 正答率（0〜100、小数点以下切り捨て）。解答数0なら0。 */
export function accuracy(correct: number, answered: number): number {
  if (answered <= 0) return 0
  return Math.floor((correct / answered) * 100)
}

/** 簿記3級の合格点（100点満点） */
export const PASS_LINE = 70

/** 簿記3級の合格基準（100点満点中70点以上）を満たすか。 */
export function isPassing(score: number): boolean {
  return score >= PASS_LINE
}
