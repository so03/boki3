import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatShort, type ISODate } from '../../lib/date'
import { updateStored, useStoredState } from '../../lib/storage'
import { CopyButton } from '../copy/CopyButton'
import type { MockRecord } from '../mock/mockExam'
import type { PlanSettings } from '../plan/generatePlan'
import { DIARY_KEY, DIARY_MAX_LENGTH, diaryText, setDiary, type Diary } from './diary'
import { buildReport, reportMarkdown, type ReportDay } from './report'
import { renderReportImage } from './reportImage'
import { ACTIVITIES, activityLabels, dayTotal, formatDuration, STUDY_LOG_KEY, type StudyLog } from './studyLog'

/** 1日1行の日記の入力欄。入力が止まったら・欄を離れたら保存する */
export function DiaryInput({ date, placeholder }: { date: ISODate; placeholder?: string }) {
  const [diary] = useStoredState<Diary>(DIARY_KEY, () => ({}))
  const saved = diaryText(diary, date)
  // 入力中の文字（入力中でなければ null で、保存値をそのまま出す。同期で変わった値もすぐ反映される）
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? saved
  const timer = useRef<number | undefined>(undefined)
  // 保存待ちの入力（日付ごと）。画面を離れたときもこれを保存する
  const pending = useRef<{ date: ISODate; value: string } | null>(null)
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const p = pending.current
    pending.current = null
    if (p) updateStored<Diary>(DIARY_KEY, {}, (d) => setDiary(d, p.date, p.value.trim()))
  }, [])
  // 画面を離れる・別の日の欄に変わるときは、保存待ちの入力をすぐ保存する
  useEffect(() => flush, [date, flush])
  return (
    <input
      type="text"
      className="diary-input"
      value={text}
      maxLength={DIARY_MAX_LENGTH}
      placeholder={placeholder ?? 'ひとこと（つまずいたこと・気づいたこと・気分など）'}
      aria-label={`${formatShort(date)}のひとこと`}
      onFocus={() => setDraft(saved)}
      onChange={(e) => {
        const v = e.target.value
        setDraft(v)
        pending.current = { date, value: v }
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => flush(), 1500)
      }}
      onBlur={() => {
        pending.current ??= { date, value: text }
        flush()
        setDraft(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
      }}
    />
  )
}

/** 今日の学習時間（「今日」の画面に出す） */
export function TodayStudyTime({ todayDate }: { todayDate: ISODate }) {
  const [log] = useStoredState<StudyLog>(STUDY_LOG_KEY, () => ({}))
  const t = dayTotal(log, todayDate)
  const parts = ACTIVITIES.filter((a) => t.seconds[a] >= 60).map((a) => `${activityLabels[a]} ${formatDuration(t.seconds[a])}`)
  return (
    <p className="muted small">
      今日の学習時間 <strong>{formatDuration(t.totalSeconds)}</strong>
      {parts.length > 0 && `（${parts.join('・')}）`}
    </p>
  )
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function DayRow({ d, todayDate }: { d: ReportDay; todayDate: ISODate }) {
  const breakdown = ACTIVITIES.filter((a) => d.seconds[a] >= 60).map((a) => `${activityLabels[a]} ${formatDuration(d.seconds[a])}`)
  const rate = d.journal.attempts ? Math.floor((d.journal.correct / d.journal.attempts) * 100) : null
  return (
    <li className={d.date === todayDate ? 'log-day today' : 'log-day'}>
      <div className="log-day-head">
        <strong>
          {d.dayNumber}日目 <span className="muted small">{formatShort(d.date)}</span>
        </strong>
        <span>{d.totalSeconds >= 60 ? formatDuration(d.totalSeconds) : <span className="muted">休み</span>}</span>
      </div>
      {(breakdown.length > 0 || rate !== null) && (
        <div className="muted small">
          {breakdown.join('・')}
          {rate !== null && `${breakdown.length ? ' ／ ' : ''}仕訳 ${d.journal.attempts}回（正答率 ${rate}%）`}
          {d.worksheetAttempts > 0 && ` ／ 第2・3問 ${d.worksheetAttempts}回`}
        </div>
      )}
      {d.events.length > 0 && (
        <ul className="log-events small">
          {d.events.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <DiaryInput date={d.date} placeholder="ひとことを書く" />
    </li>
  )
}

interface Props {
  settings: PlanSettings
  todayDate: ISODate
}

export function LogView({ settings, todayDate }: Props) {
  const [log] = useStoredState<StudyLog>(STUDY_LOG_KEY, () => ({}))
  const [diary] = useStoredState<Diary>(DIARY_KEY, () => ({}))
  const [mocks] = useStoredState<MockRecord[]>('mockRecords', () => [])
  const [lessonsRead] = useStoredState<Record<string, string>>('lessonsRead', () => ({}))
  const [imageState, setImageState] = useState<'idle' | 'busy' | 'error'>('idle')
  const report = useMemo(
    () =>
      buildReport({
        startDate: settings.startDate,
        examDate: settings.examDate,
        todayDate,
        log,
        diary,
        mocks,
        lessonsRead,
      }),
    [settings.startDate, settings.examDate, todayDate, log, diary, mocks, lessonsRead],
  )
  const fileBase = `boki3-log-${todayDate}`
  const breakdown = ACTIVITIES.filter((a) => report.seconds[a] >= 60).map(
    (a) => `${activityLabels[a]} ${formatDuration(report.seconds[a])}`,
  )

  return (
    <section>
      <h2>学習日記</h2>
      <p className="muted small">
        アプリを開いて操作している時間を、教科書・演習・模試ごとに自動で記録しています（しばらく操作がない間は数えません）。
        毎日のひとことと合わせて、合格体験記の材料として書き出せます。
      </p>

      <div className="tiles">
        <div className="tile">
          <div className="muted small">合計学習時間</div>
          <div className="tile-value">{formatDuration(report.totalSeconds)}</div>
          <div className="muted small">{breakdown.join('・') || 'まだ記録がありません'}</div>
        </div>
        <div className="tile">
          <div className="muted small">学習した日</div>
          <div className="tile-value">{report.studyDays}日</div>
          <div className="muted small">
            {formatShort(report.startDate)}から{report.days.length}日間
          </div>
        </div>
        <div className="tile">
          <div className="muted small">仕訳を解いた回数</div>
          <div className="tile-value">{report.journal.attempts}回</div>
          <div className="muted small">
            {report.journal.attempts
              ? `正答率 ${Math.floor((report.journal.correct / report.journal.attempts) * 100)}%`
              : 'この記録を始めてからの回数'}
          </div>
        </div>
      </div>

      <h3>今日のひとこと</h3>
      <DiaryInput date={todayDate} />

      <h3>書き出す</h3>
      <div className="export-actions">
        <CopyButton getText={() => reportMarkdown(report)} label="Markdownでコピー" hint="ブログやnoteに貼り付けられます" />
        <div className="row-actions">
          <button onClick={() => download(`${fileBase}.md`, new Blob([reportMarkdown(report)], { type: 'text/markdown' }))}>
            Markdownを保存
          </button>
          <button
            disabled={imageState === 'busy'}
            onClick={async () => {
              setImageState('busy')
              try {
                download(`${fileBase}.png`, await renderReportImage(report))
                setImageState('idle')
              } catch {
                setImageState('error')
              }
            }}
          >
            {imageState === 'busy' ? '画像を作成中…' : '画像を保存'}
          </button>
        </div>
        {imageState === 'error' && <p className="error small">画像を作れませんでした。</p>}
      </div>

      {report.journeys.length > 0 && (
        <>
          <h3>苦手だった論点</h3>
          <ul className="topic-list">
            {report.journeys.map((j) => (
              <li key={j.topicId}>
                <div className="topic-name">{j.name}</div>
                <div className="small">
                  {formatShort(j.weakOn)}に苦手 →{' '}
                  {j.resolvedOn ? <span className="pass">{formatShort(j.resolvedOn)}に克服</span> : <span className="muted">克服中</span>}
                </div>
              </li>
            ))}
          </ul>
          <p className="muted small">直近の正答率が70%未満になったら苦手、その後80%以上に戻ったら克服としています。</p>
        </>
      )}

      <h3>日ごとの記録</h3>
      <ul className="log-days">
        {[...report.days].reverse().map((d) => (
          <DayRow key={d.date} d={d} todayDate={todayDate} />
        ))}
      </ul>
    </section>
  )
}
