import { useState, type ReactNode } from 'react'
import { useIsPhone } from '../../lib/useIsPhone'
import { BlankField } from './BlankField'
import { ClosingMobile } from './ClosingMobile'
import { CopyButton } from '../copy/CopyButton'
import { worksheetCopyText } from '../../lib/copyText'
import { clearWorksheetDraft, loadWorksheetDraft, saveWorksheetDraft } from '../drill/session'
import {
  countUnfilled,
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
  /** 解答欄の後ろに置くボタン（採点する） */
  footer?: ReactNode
}

/** 資料と解答欄の表示（状態は親が持つ） */
export function WorksheetBody({ worksheet, answers, onChange: set, result = null, footer }: BodyProps) {
  const phone = useIsPhone()
  const [asTable, setAsTable] = useState(false)
  if (phone && worksheet.closing && !asTable) {
    return (
      <ClosingMobile
        worksheet={worksheet}
        closing={worksheet.closing}
        answers={answers}
        onChange={set}
        result={result}
        footer={footer}
        onShowTable={() => setAsTable(true)}
      />
    )
  }

  const renderBlank = (b: BlankCell) => <BlankField blank={b} value={answers[b.id]} onChange={(v) => set(b.id, v)} result={result} />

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
      {footer}
      {phone && worksheet.closing && (
        <p className="small">
          <button className="link" onClick={() => setAsTable(false)}>
            スマホ用の画面に戻す
          </button>
        </p>
      )}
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
  // スマホ用の第3問は解答欄が縦に長いので、採点結果を上に出す
  const resultFirst = useIsPhone() && !!worksheet.closing

  const grade = () => {
    if (resultFirst) {
      // 採点ボタンがいつも画面の下にあるので、解き終わる前に押してしまったときに戻れるようにする
      const rest = countUnfilled(worksheet, answers)
      const unit = worksheet.closing?.form === 'worksheet8' ? '行' : 'か所'
      if (rest > 0 && !window.confirm(`未記入が ${rest}${unit}あります。採点しますか？`)) return
    }
    const r = gradeWorksheet(worksheet, answers)
    setResult(r)
    if (keepDraft) clearWorksheetDraft(worksheet.id)
    onGraded(r)
    if (resultFirst) window.scrollTo(0, 0)
  }

  const explanation = (
    <ul className="ws-list">
      {worksheet.explanation.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  )
  const resultBox = result && (
    <div className={`result ${result.score === worksheet.maxScore ? 'ok' : 'ng'}`}>
      <strong>
        {result.score} / {worksheet.maxScore} 点
      </strong>
      <span className="muted small">
        （正解 {result.correctUnits} / {result.totalUnits}）
      </span>
      {resultFirst ? (
        <details>
          <summary>解説をまとめて見る</summary>
          {explanation}
        </details>
      ) : (
        explanation
      )}
      <CopyButton getText={() => worksheetCopyText(worksheet, answers, result.score)} />
      <button className="primary" onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  )

  return (
    <div>
      {resultFirst && resultBox}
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
        footer={
          !result && (
            <button className="primary" onClick={grade}>
              採点する
            </button>
          )
        }
      />
      {!resultFirst && resultBox}
    </div>
  )
}
