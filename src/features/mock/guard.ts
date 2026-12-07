/** 模擬試験の実施中かどうか（画面を離れる前の確認に使う） */
let running = false

export function setExamRunning(value: boolean): void {
  running = value
}

/** 試験中なら確認ダイアログを出し、離れてよければ true */
export function confirmLeaveExam(): boolean {
  if (!running) return true
  const ok = window.confirm('模擬試験の途中です。移動すると解答は失われます。移動しますか？')
  if (ok) running = false
  return ok
}
