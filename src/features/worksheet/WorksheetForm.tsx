import { useState } from 'react'
import { AmountInput } from '../drill/AmountInput'
import { CopyButton } from '../copy/CopyButton'
import { worksheetCopyText } from '../../lib/copyText'
import { clearWorksheetDraft, loadWorksheetDraft, saveWorksheetDraft } from '../drill/session'
import {
  gradeWorksheet,
  isBlank,
  type BlankCell,
  type Cell,
  type Worksheet,
  type WorksheetAnswers,
  type WorksheetResult,
} from '../../lib/worksheet'

const yen = (v: number) => v.toLocaleString('ja-JP')

interface BodyProps {
  worksheet: Worksheet
  answers: WorksheetAnswers
  onChange: (id: string, value: string | boolean) => void
  /** 採点後なら正誤を表示し、入力を無効にする */
  result?: WorksheetResult | null
}

/** 資料と解答欄の表示（状態は親が持つ） */
export function WorksheetBody({ worksheet, answers, onChange: set, result = null }: BodyProps) {
  const renderBlank = (b: BlankCell) => {
    const state = result ? (result.blankResults[b.id] ? 'ok' : 'ng') : ''
    const correction =
      result && !result.blankResults[b.id] ? (
        <span className="correction">
          {b.kind === 'number' ? (b.answer === 0 ? '（空欄）' : `${b.deduction ? '△' : ''}${yen(b.answer)}`) : b.kind === 'choice' ? b.answer : b.answer ? '✓' : '—'}
        </span>
      ) : null
    switch (b.kind) {
      case 'number':
        return (
          <span className={`blank ${state}`}>
            <AmountInput
              deduction={b.deduction}
              label={b.id}
              disabled={!!result}
              value={(answers[b.id] as string) ?? ''}
              onChange={(v) => set(b.id, v)}
            />
            {correction}
          </span>
        )
      case 'choice':
        return (
          <span className={`blank ${state}`}>
            <select
              aria-label={b.id}
              disabled={!!result}
              value={(answers[b.id] as string) ?? ''}
              onChange={(e) => set(b.id, e.target.value)}
            >
              <option value="">—</option>
              {b.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            {correction}
          </span>
        )
      case 'check':
        return (
          <span className={`blank ${state}`}>
            <input
              type="checkbox"
              aria-label={b.id}
              disabled={!!result}
              checked={answers[b.id] === true}
              onChange={(e) => set(b.id, e.target.checked)}
            />
            {correction}
          </span>
        )
    }
  }

  const renderCell = (c: Cell) => {
    if (isBlank(c)) return renderBlank(c)
    if (typeof c === 'number') return yen(c)
    return c ?? ''
  }

  return (
    <div className="worksheet">
      {worksheet.blocks.map((block, i) => {
        switch (block.type) {
          case 'text':
            return (
              <p key={i} className="question-text">
                {block.text}
              </p>
            )
          case 'list':
            return (
              <ul key={i} className="ws-list">
                {block.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            )
          case 'cloze':
            return (
              <p key={i} className="cloze">
                {block.parts.map((p, j) => (
                  <span key={j}>{isBlank(p) ? renderBlank(p) : p}</span>
                ))}
              </p>
            )
          case 'table':
            return (
              <div key={i} className="table-wrap">
                <table className={`ws-table ${block.header.length > 6 ? 'wide' : ''}`}>
                  {block.caption && <caption>{block.caption}</caption>}
                  <thead>
                    <tr>
                      {block.header.map((h, j) => (
                        <th key={j}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((c, j) => (
                          <td key={j} className={typeof c === 'number' || (isBlank(c) && c.kind === 'number') ? 'num' : ''}>
                            {renderCell(c)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
        }
      })}
    </div>
  )
}

interface Props {
  worksheet: Worksheet
  onGraded: (result: WorksheetResult) => void
  onDone: () => void
  doneLabel?: string
  /** 採点前の入力内容をこの端末に保存し、中断・リロードしても続きから解けるようにする */
  keepDraft?: boolean
}

/** 第2問・第3問形式（表の穴埋め・選択・チェック）の解答フォーム */
export function WorksheetForm({ worksheet, onGraded, onDone, doneLabel = '戻る', keepDraft = false }: Props) {
  const [answers, setAnswers] = useState<WorksheetAnswers>(() => (keepDraft && loadWorksheetDraft(worksheet)) || {})
  const [result, setResult] = useState<WorksheetResult | null>(null)
  return (
    <div>
      <WorksheetBody
        worksheet={worksheet}
        answers={answers}
        result={result}
        onChange={(id, v) =>
          setAnswers((a) => {
            const next = { ...a, [id]: v }
            if (keepDraft) saveWorksheetDraft(worksheet.id, next)
            return next
          })
        }
      />
      {!result ? (
        <button
          className="primary"
          onClick={() => {
            const r = gradeWorksheet(worksheet, answers)
            setResult(r)
            if (keepDraft) clearWorksheetDraft(worksheet.id)
            onGraded(r)
          }}
        >
          採点する
        </button>
      ) : (
        <div className={`result ${result.score === worksheet.maxScore ? 'ok' : 'ng'}`}>
          <strong>
            {result.score} / {worksheet.maxScore} 点
          </strong>
          <span className="muted small">
            （正解 {result.correctUnits} / {result.totalUnits}）
          </span>
          <ul className="ws-list">
            {worksheet.explanation.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <CopyButton getText={() => worksheetCopyText(worksheet, answers, result.score)} />
          <button className="primary" onClick={onDone}>
            {doneLabel}
          </button>
        </div>
      )}
    </div>
  )
}
