import { useState } from 'react'
import { isValidDate } from '../../lib/date'
import type { PlanSettings } from '../plan/generatePlan'
import { FontSection } from './FontSection'
import { SyncSection } from './SyncSection'

function sameSettings(a: PlanSettings, b: PlanSettings): boolean {
  return a.startDate === b.startDate && a.examDate === b.examDate && a.minutesPerDay === b.minutesPerDay
}

/** 出題区分が改定される最初の日 */
const SYLLABUS_CHANGE = '2027-04-01'

interface Props {
  settings: PlanSettings
  onSave: (s: PlanSettings) => void
  onReset: () => void
}

export function SettingsView({ settings, onSave, onReset }: Props) {
  const [draft, setDraft] = useState(settings)
  const [saved, setSaved] = useState(false)
  // 他の端末から設定が同期されたら、編集中でなければフォームに反映する
  const [base, setBase] = useState(settings)
  if (settings !== base) {
    setBase(settings)
    if (sameSettings(draft, base)) setDraft(settings)
  }
  const change = (next: PlanSettings) => {
    setDraft(next)
    setSaved(false)
  }
  const valid =
    isValidDate(draft.startDate) &&
    isValidDate(draft.examDate) &&
    draft.examDate > draft.startDate &&
    draft.minutesPerDay >= 15

  return (
    <section>
      <h2>設定</h2>
      <form
        className="settings"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onSave(draft)
          setSaved(true)
        }}
      >
        <label>
          受験日
          <input
            type="date"
            value={draft.examDate}
            onChange={(e) => change({ ...draft, examDate: e.target.value })}
          />
        </label>
        <label>
          学習開始日
          <input
            type="date"
            value={draft.startDate}
            onChange={(e) => change({ ...draft, startDate: e.target.value })}
          />
        </label>
        <label>
          1日の学習時間（分）
          <input
            type="number"
            min={15}
            step={15}
            value={draft.minutesPerDay}
            onChange={(e) => change({ ...draft, minutesPerDay: Number(e.target.value) })}
          />
        </label>
        {draft.examDate >= SYLLABUS_CHANGE && (
          <p className="error">
            2027年4月以降の試験は出題範囲が改定されます（手形の削除、定率法の追加など）。このアプリの論点・問題は2027年3月までの試験向けです。
          </p>
        )}
        {!valid && <p className="error">受験日は開始日より後、学習時間は15分以上にしてください。</p>}
        <p className="muted small">
          受験日や開始日を変えると計画が作り直され、計画のチェック状況はリセットされます（演習の記録は残ります）。
          ネット試験は全国のテストセンターで随時受験でき、予約は3日後以降から可能です。
        </p>
        <button className="primary" type="submit" disabled={!valid}>
          保存して計画を作り直す
        </button>
        {saved && <span className="muted small"> 保存しました</span>}
      </form>

      <FontSection />

      <SyncSection />

      <h3>データ</h3>
      <p className="muted small">
        学習データはこのブラウザ内に保存されています。削除すると同期も解除されます（同期先のGistのデータは残ります）。
      </p>
      <button
        className="danger"
        onClick={() => {
          if (window.confirm('この端末の計画・演習記録をすべて削除します。よろしいですか？')) onReset()
        }}
      >
        すべてのデータを削除
      </button>
    </section>
  )
}
