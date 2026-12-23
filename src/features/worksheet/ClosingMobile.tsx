import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { entryInputError, matchesWhenMerged, parseAmount, toLines } from '../../lib/journal'
import { buildLedger, isMemoTouched, memoChanges, readMemo, sumCells, type Ledger } from '../../lib/closingMemo'
import {
  isBlank,
  isWorksheetTouched,
  type BlankCell,
  type Block,
  type Cell,
  type ClosingInfo,
  type Worksheet,
  type WorksheetAnswers,
  type WorksheetResult,
} from '../../lib/worksheet'
import { JournalAnswerTable, JournalInputTable } from '../drill/JournalInput'
import { BlankField } from './BlankField'

const yen = (v: number) => v.toLocaleString('ja-JP')
/** 残高を「借 1,000」「貸 1,000」の形にする（借方残高は正） */
const sided = (v: number) => (v === 0 ? '0' : `${v > 0 ? '借' : '貸'} ${yen(Math.abs(v))}`)

type TableBlock = Extract<Block, { type: 'table' }>
type SetAnswer = (id: string, value: string | boolean) => void

interface Props {
  worksheet: Worksheet
  closing: ClosingInfo
  answers: WorksheetAnswers
  onChange: SetAnswer
  result: WorksheetResult | null
  /** 採点するボタン（模試では出さない） */
  footer?: ReactNode
  onShowTable: () => void
}

/**
 * 第3問のスマホ用の画面。資料と横に長い表を行き来しなくて済むよう、2段階に分ける。
 * ① 決算整理事項を1件ずつ表示し、整理仕訳をメモする（採点しない下書き。計算用紙の代わり）
 * ② 科目ごとに、メモを反映した残高を見ながら解答欄を埋める
 * 解答欄は表の画面と同じ answers を使うので、採点・保存・記録は変わらない。
 */
export function ClosingMobile({ worksheet, closing, answers, onChange, result, footer, onShowTable }: Props) {
  const count = closing.adjustments.length
  const memos = closing.adjustments.map((_, i) => readMemo(answers, i))
  const memoed = memos.filter(isMemoTouched).length
  // 続きから解くときは、手を付けていないところから始める
  const [step, setStep] = useState<'memo' | 'answer'>(() =>
    result || isWorksheetTouched(answers) || memoed === count ? 'answer' : 'memo',
  )
  const [index, setIndex] = useState(() => Math.max(0, memos.findIndex((m) => !isMemoTouched(m))))
  const [showBalance, setShowBalance] = useState(false)
  const ledger = useMemo(() => buildLedger(closing, answers), [closing, answers])

  // 切り替えたら先頭から見えるようにする（最初の表示では動かさない）
  const topRef = useRef<HTMLDivElement>(null)
  const go = (nextStep: 'memo' | 'answer', nextIndex = index) => {
    setStep(nextStep)
    setIndex(nextIndex)
    const top = topRef.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView()
  }

  const memo = memos[index]
  const adjustment = closing.adjustments[index]
  const memoOk = (i: number) => {
    const entry = { debit: toLines(memos[i].debit), credit: toLines(memos[i].credit) }
    return matchesWhenMerged(entry, closing.adjustments[i].entry)
  }
  const memoError = !result && isMemoTouched(memo) ? entryInputError(memo.debit, memo.credit) : null
  const last = index === count - 1

  return (
    <div className="closing" ref={topRef}>
      <div className="closing-tabs">
        <button aria-pressed={step === 'memo'} onClick={() => go('memo')}>
          ① 整理仕訳{' '}
          <span className="small">
            {memoed}/{count}
          </span>
        </button>
        <button aria-pressed={step === 'answer'} onClick={() => go('answer')}>
          ② 解答欄
        </button>
      </div>

      {step === 'memo' ? (
        <>
          <nav className="closing-steps" aria-label="決算整理事項">
            {closing.adjustments.map((_, i) => (
              <button
                key={i}
                aria-label={`決算整理事項${i + 1}`}
                aria-current={i === index ? 'step' : undefined}
                className={result ? (memoOk(i) ? 'ok' : isMemoTouched(memos[i]) ? 'ng' : '') : isMemoTouched(memos[i]) ? 'answered' : ''}
                onClick={() => go('memo', i)}
              >
                {i + 1}
              </button>
            ))}
          </nav>
          {index === 0 && !result && (
            <p className="muted small closing-note">
              整理仕訳を1件ずつメモすると、②で使う残高に反映されます。メモは採点されません。
            </p>
          )}
          <p className="muted small closing-note">会計期間：{closing.period}</p>
          <p className="question-text">
            {index + 1}. {adjustment.text}
          </p>
          {(!result || isMemoTouched(memo)) && (
            <JournalInputTable
              key={index}
              question={closing}
              value={memo}
              disabled={!!result}
              onChange={(next) => memoChanges(index, memo, next).forEach(([id, v]) => onChange(id, v))}
            />
          )}
          {memoError && <p className="muted small">{memoError}</p>}
          {result && (
            <div className={`result ${memoOk(index) ? 'ok' : 'ng'}`}>
              <strong>{memoOk(index) ? '○ メモは正しい仕訳です' : isMemoTouched(memo) ? '× 正しい仕訳' : '正しい仕訳'}</strong>
              <JournalAnswerTable question={{ answer: adjustment.entry }} />
              <p>{adjustment.note}</p>
            </div>
          )}
        </>
      ) : (
        <AnswerStep worksheet={worksheet} closing={closing} answers={answers} onChange={onChange} result={result} ledger={ledger} />
      )}

      <div className={`answer-bar closing-bar ${result ? 'graded' : ''}`}>
        <button onClick={() => setShowBalance(true)}>残高を見る</button>
        {step === 'memo' ? (
          <button className="primary" onClick={() => (last ? go('answer') : go('memo', index + 1))}>
            {last ? '② 解答欄へ' : '次の整理事項へ'}
          </button>
        ) : (
          footer
        )}
      </div>
      <p className="small">
        <button className="link" onClick={onShowTable}>
          本試験と同じ表の形で表示する
        </button>
      </p>
      {showBalance && <BalanceSheet period={closing.period} ledger={ledger} onClose={() => setShowBalance(false)} />}
    </div>
  )
}

/** 決算整理前残高試算表と、メモを反映した残高（画面の下から出す） */
function BalanceSheet({ period, ledger, onClose }: { period: string; ledger: Ledger; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="balance-sheet"
      aria-label="残高"
      onClose={onClose}
      // 外側（背景）を押したら閉じる
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="balance-sheet-body">
        <div className="balance-sheet-head">
          <strong>残高</strong>
          <button onClick={() => ref.current?.close()}>閉じる</button>
        </div>
        <p className="muted small closing-note">会計期間：{period}</p>
        <table className="ws-table">
          <thead>
            <tr>
              <th>勘定科目</th>
              <th>決算整理前</th>
              <th>メモを反映</th>
            </tr>
          </thead>
          <tbody>
            {[...ledger.accounts.values()].map((a) => (
              <tr key={a.account}>
                <td>{a.account}</td>
                <td className="num">{a.before === 0 ? '' : sided(a.before)}</td>
                <td className="num">{a.debit || a.credit ? <strong>{sided(a.after)}</strong> : <span className="muted">同じ</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small">
          メモを反映した収益 {yen(ledger.revenue)} − 費用 {yen(ledger.expense)} ＝ <strong>{yen(ledger.revenue - ledger.expense)}</strong>
        </p>
      </div>
    </dialog>
  )
}

interface StepProps {
  worksheet: Worksheet
  closing: ClosingInfo
  answers: WorksheetAnswers
  onChange: SetAnswer
  result: WorksheetResult | null
  ledger: Ledger
}

function AnswerStep({ worksheet, closing, answers, onChange, result, ledger }: StepProps) {
  const hasBlank = (b: Block) => b.type === 'table' && b.rows.some((row) => row.some(isBlank))
  // 資料（決算整理前残高試算表・決算整理事項）は①と「残高を見る」で出すので、問題文と解答欄だけを並べる
  const blocks = worksheet.blocks.filter((b) => b.type === 'text' || hasBlank(b))
  return (
    <>
      {closing.form === 'statements' && !result && (
        <p className="muted small closing-note">
          ボタンが出ない欄は、「残高を見る」で金額を確かめて自分で入力します（表示科目への読み替え、純額の計算など）。
        </p>
      )}
      {blocks.map((b, i) => {
        // 会計期間は①と「残高を見る」にも出しているので、解答欄を上に出すために問題文はたたんでおく
        if (b.type === 'text' && i === 0)
          return (
            <details key={i} className="closing-question small">
              <summary>問題文</summary>
              <p>{b.text}</p>
            </details>
          )
        if (b.type === 'text')
          return (
            <p key={i} className="question-text">
              {b.text}
            </p>
          )
        if (b.type !== 'table') return null
        return closing.form === 'worksheet8' ? (
          <Worksheet8Answer key={i} table={b} answers={answers} onChange={onChange} result={result} ledger={ledger} />
        ) : (
          <ListAnswer key={i} table={b} answers={answers} onChange={onChange} result={result} ledger={ledger} />
        )
      })}
    </>
  )
}

interface AnswerProps {
  table: TableBlock
  answers: WorksheetAnswers
  onChange: SetAnswer
  result: WorksheetResult | null
  ledger: Ledger
}

interface Item {
  name: string
  cell: Cell
  /** 後T/Bの借方・貸方 */
  side?: '借方' | '貸方'
}

/** 左右に並ぶ表（T字形）を、縦1列のまとまりに並べ替える */
function toSections({ header, rows }: TableBlock): { title: string | null; items: Item[] }[] {
  if (header.length === 3) {
    // 後T/B: 借方｜勘定科目｜貸方
    const items = rows.flatMap(([debit, name, credit]): Item[] => [
      ...(debit === null ? [] : [{ name: String(name), cell: debit, side: '借方' as const }]),
      ...(credit === null ? [] : [{ name: String(name), cell: credit, side: '貸方' as const }]),
    ])
    return [{ title: null, items }]
  }
  // 財務諸表: 科目｜金額｜科目｜金額、当期純利益: 項目｜金額
  const pairs = header.length === 4 ? [0, 2] : [0]
  return pairs.map((c) => ({
    title: pairs.length > 1 ? header[c] : null,
    items: rows.filter((row) => row[c + 1] !== null).map((row) => ({ name: (row[c] as string | null) ?? '合計', cell: row[c + 1] })),
  }))
}

/** 後T/B・損益計算書・貸借対照表の解答欄（科目を縦に並べる） */
function ListAnswer({ table, answers, onChange, result, ledger }: AnswerProps) {
  return (
    <div className="closing-list">
      {table.caption && <h3>{table.caption}</h3>}
      {toSections(table).map(({ title, items }, s) => (
        <div key={s}>
          {title && <h4>{title}</h4>}
          <ul>
            {items.map((item, i) => (
              <li key={i} className={isBlank(item.cell) ? 'has-blank' : ''}>
                <div className="closing-row">
                  <span className="closing-name">
                    {item.name}
                    {item.side && <span className="muted small"> {item.side}</span>}
                  </span>
                  {isBlank(item.cell) ? (
                    <BlankField
                      blank={item.cell}
                      label={`${title ?? ''}${item.name}${item.side ?? ''}`}
                      value={answers[item.cell.id]}
                      onChange={(v) => onChange((item.cell as BlankCell).id, v)}
                      result={result}
                    />
                  ) : (
                    <span className="closing-fixed">{typeof item.cell === 'number' ? yen(item.cell) : item.cell}</span>
                  )}
                </div>
                {!result && isBlank(item.cell) && (
                  <ItemHint
                    blank={item.cell}
                    ledger={ledger}
                    others={items.filter((x) => x !== item && x.side === item.side).map((x) => x.cell)}
                    answers={answers}
                    onFill={(v) => onChange((item.cell as BlankCell).id, yen(v))}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** 解答欄の下に出す、メモや入力済みの金額からの計算結果（押すと欄に入る） */
function ItemHint({
  blank,
  ledger,
  others,
  answers,
  onFill,
}: {
  blank: BlankCell
  ledger: Ledger
  /** 同じ列のほかの欄（合計の計算に使う） */
  others: Cell[]
  answers: WorksheetAnswers
  onFill: (value: number) => void
}) {
  if (blank.kind !== 'number') return null
  const fill = (label: string, value: number) => (
    // 入力済みと同じ金額なら押せなくする。メモを直して金額が変わると、また押せるようになる
    <button className="closing-fill" disabled={parseAmount(String(answers[blank.id] ?? '')) === value} onClick={() => onFill(value)}>
      {label} <strong>{yen(value)}</strong> を入れる
    </button>
  )
  if (blank.calc === 'total') {
    // 控除額（△）の欄は純額の欄に含まれているので足さない
    const cells = others.filter((c) => !(isBlank(c) && c.kind === 'number' && c.deduction))
    const { total, missing } = sumCells(cells.map((c) => (isBlank(c) ? (answers[c.id] as string | undefined) : (c ?? 0))))
    return missing > 0 ? <p className="muted small">ほかの欄をすべて埋めると、合計を計算できます</p> : fill('計', total)
  }
  if (blank.calc === 'netIncome') {
    const value = ledger.revenue - ledger.expense
    return value < 0 ? null : fill(`収益 ${yen(ledger.revenue)} − 費用 ${yen(ledger.expense)} ＝`, value)
  }
  if (!blank.source) return null
  const a = ledger.accounts.get(blank.source)
  // 空欄になっているのは整理仕訳で金額が動いた科目だけ
  if (!a || (a.debit === 0 && a.credit === 0)) return <p className="muted small">①にこの科目の整理仕訳がまだありません</p>
  return fill(`残高 ${a.after < 0 ? '貸' : '借'}`, Math.abs(a.after))
}

const GROUPS = [
  { name: '修正記入', short: '修正', cols: [3, 4] },
  { name: '損益計算書', short: '損益', cols: [5, 6] },
  { name: '貸借対照表', short: '貸借', cols: [7, 8] },
] as const

/** 続けて押したときに、次の科目まで振り分けてしまわないための間隔（ミリ秒） */
const DOUBLE_TAP_MS = 400

/** 精算表の解答欄（1科目ずつ記入する。下の一覧で全体を確かめ、押した科目に移れる） */
function Worksheet8Answer({ table, answers, onChange, result, ledger }: AnswerProps) {
  const { rows } = table
  const text = (c: Cell) => (isBlank(c) ? ((answers[c.id] as string | undefined) ?? '') : '')
  const isRowTouched = (row: Cell[]) => row.some((c) => text(c).trim() !== '')
  const [current, setCurrent] = useState(() => Math.max(0, result ? 0 : rows.findIndex((r) => !isRowTouched(r))))
  const cardRef = useRef<HTMLDivElement>(null)
  const lastPost = useRef(-Infinity)

  const row = rows[current]
  const name = String(row[0])
  const isTotal = current === rows.length - 1
  const isNetIncome = current === rows.length - 2
  const memoed = ledger.accounts.get(name) ?? { before: 0, after: 0, debit: 0, credit: 0 }
  // メモがない科目は、修正記入欄に自分で入力した金額を残高に反映する
  const typed = { debit: sumCells([text(row[3])]).total, credit: sumCells([text(row[4])]).total }
  const useTyped = memoed.debit === 0 && memoed.credit === 0 && (typed.debit > 0 || typed.credit > 0)
  const account = useTyped ? { ...memoed, ...typed, after: memoed.before + typed.debit - typed.credit } : memoed

  const write = (col: number, value: number) => {
    const c = row[col]
    if (isBlank(c)) onChange(c.id, value > 0 ? yen(value) : '')
  }
  /** 修正記入欄にメモの金額を、損益計算書か貸借対照表の欄に残高を入れて、次の科目へ進む */
  const post = (at: number, to: 'pl' | 'bs' | null) => {
    if (at - lastPost.current < DOUBLE_TAP_MS) return
    lastPost.current = at
    const debit = Math.max(0, account.after)
    const credit = Math.max(0, -account.after)
    write(3, account.debit)
    write(4, account.credit)
    write(5, to === 'pl' ? debit : 0)
    write(6, to === 'pl' ? credit : 0)
    write(7, to === 'bs' ? debit : 0)
    write(8, to === 'bs' ? credit : 0)
    setCurrent(current + 1)
  }
  const columnTotal = (col: number) =>
    sumCells(rows.slice(0, -1).map((r) => (text(r[col]).trim() === '' ? 0 : text(r[col])))).total
  // まだ記入していない行と、金額として読めない欄がある行。残っている間は合計を計算しない
  const unfinished = rows
    .slice(0, -1)
    .filter((r) => !isRowTouched(r) || r.some((c) => text(c).trim() !== '' && sumCells([text(c)]).missing > 0)).length

  const jump = (i: number) => {
    setCurrent(i)
    cardRef.current?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="ws8">
      <div className="ws8-card" ref={cardRef}>
        <div className="ws8-head">
          <button aria-label="前の科目" disabled={current === 0} onClick={() => setCurrent(current - 1)}>
            ←
          </button>
          <div>
            <strong>{name}</strong>
            <div className="muted small">
              {current + 1} / {rows.length}
            </div>
          </div>
          <button aria-label="次の科目" disabled={isTotal} onClick={() => setCurrent(current + 1)}>
            →
          </button>
        </div>

        <div className="ws8-info">
          {isTotal ? (
            <>
              試算表 借 {yen(row[1] as number)} ／ 貸 {yen(row[2] as number)}
            </>
          ) : isNetIncome ? (
            <>
              収益 {yen(ledger.revenue)} − 費用 {yen(ledger.expense)} ＝ <strong>{yen(ledger.revenue - ledger.expense)}</strong>
            </>
          ) : (
            <>
              試算表 {account.before === 0 ? 'なし' : sided(account.before)}
              {(account.debit > 0 || account.credit > 0) && (
                <>
                  {' '}
                  → {useTyped ? '修正記入' : 'メモ'}を反映 <strong>{sided(account.after)}</strong>
                </>
              )}
            </>
          )}
        </div>

        {!result && !isNetIncome && (
          <div className="ws8-actions">
            {isTotal && unfinished > 0 ? (
              <p className="muted small">あと{unfinished}行を記入すると、合計を計算できます</p>
            ) : isTotal ? (
              <button onClick={() => [3, 4, 5, 6, 7, 8].forEach((c) => write(c, columnTotal(c)))}>各列の合計を計算して入れる</button>
            ) : account.after !== 0 ? (
              <>
                <button onClick={(e) => post(e.timeStamp, 'pl')}>損益計算書へ</button>
                <button onClick={(e) => post(e.timeStamp, 'bs')}>貸借対照表へ</button>
              </>
            ) : account.debit > 0 || account.credit > 0 ? (
              <button onClick={(e) => post(e.timeStamp, null)}>残高0（修正記入だけ）</button>
            ) : (
              <p className="muted small">①にこの科目の整理仕訳がまだありません</p>
            )}
          </div>
        )}

        <div className="ws8-grid">
          <span />
          <span className="muted small">借方</span>
          <span className="muted small">貸方</span>
          {GROUPS.map((g) => {
            const cells = g.cols.map((c) => row[c])
            if (!cells.some(isBlank)) return null
            return [
              <span key={g.name} className="small">
                {g.name}
              </span>,
              ...cells.map((c, i) => (
                // key に行番号を含め、科目を移ったら入力欄を作り直す
                <span key={`${current}-${g.name}-${i}`}>
                  {isBlank(c) && (
                    <BlankField
                      blank={c}
                      label={`${name} ${g.name} ${i === 0 ? '借方' : '貸方'}`}
                      value={answers[c.id]}
                      onChange={(v) => onChange(c.id, v)}
                      result={result}
                    />
                  )}
                </span>
              )),
            ]
          })}
        </div>
      </div>

      <h3>記入した精算表</h3>
      <ul className="ws8-overview">
        <li className="ws8-overview-head small muted" aria-hidden="true">
          <span>勘定科目</span>
          {GROUPS.map((g) => (
            <span key={g.name}>{g.short}</span>
          ))}
        </li>
        {rows.map((r, i) => {
          const ok = result && r.filter(isBlank).every((b) => result.blankResults[b.id])
          return (
            <li key={i}>
              <button aria-current={i === current ? 'true' : undefined} onClick={() => jump(i)}>
                <span>
                  {result && <strong className={ok ? 'pass' : 'fail'}>{ok ? '○' : '×'} </strong>}
                  {String(r[0])}
                </span>
                {GROUPS.map((g) => (
                  <span key={g.name} className="ws8-values">
                    {g.cols.map((c, side) => text(r[c]).trim() !== '' && <span key={c}>{`${side === 0 ? '借' : '貸'} ${text(r[c])}`}</span>)}
                  </span>
                ))}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
