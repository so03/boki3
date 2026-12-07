/**
 * 商品有高帳（先入先出法・移動平均法）の問題を、取引の一覧から組み立てる。
 * 払出単価・残高はここで計算する。
 */
import type { BlankCell, Cell, Worksheet } from '../lib/worksheet'

export type InventoryOp =
  | { date: string; kind: 'open'; qty: number; price: number }
  | { date: string; kind: 'in'; qty: number; price: number }
  | { date: string; kind: 'out'; qty: number; salePrice: number }

interface Lot {
  qty: number
  price: number
}

const num = (id: string, answer: number, group: string): BlankCell => ({ id, kind: 'number', answer, group })

export interface InventoryResult {
  rows: Cell[][]
  cogs: number
  sales: number
  endingQty: number
  endingAmount: number
}

export function buildInventoryRows(ops: InventoryOp[], method: 'fifo' | 'average'): InventoryResult {
  let lots: Lot[] = []
  const rows: Cell[][] = []
  let cogs = 0
  let sales = 0
  ops.forEach((op, i) => {
    const g = `inv${i}`
    const label = op.kind === 'open' ? '前月繰越' : op.kind === 'in' ? '仕入' : '売上'
    let outLines: Lot[] = []
    if (op.kind === 'out') {
      sales += op.qty * op.salePrice
      if (method === 'fifo') {
        let need = op.qty
        const next: Lot[] = []
        for (const lot of lots) {
          if (need > 0) {
            const take = Math.min(need, lot.qty)
            outLines.push({ qty: take, price: lot.price })
            need -= take
            if (lot.qty > take) next.push({ qty: lot.qty - take, price: lot.price })
          } else next.push(lot)
        }
        if (need > 0) throw new Error('在庫不足')
        lots = next
      } else {
        const [lot] = lots
        if (!lot || lot.qty < op.qty) throw new Error('在庫不足')
        outLines = [{ qty: op.qty, price: lot.price }]
        lots = lot.qty === op.qty ? [] : [{ qty: lot.qty - op.qty, price: lot.price }]
      }
      cogs += outLines.reduce((s, l) => s + l.qty * l.price, 0)
    } else if (method === 'fifo') {
      lots = [...lots, { qty: op.qty, price: op.price }]
    } else {
      const qty = (lots[0]?.qty ?? 0) + op.qty
      const amount = (lots[0] ? lots[0].qty * lots[0].price : 0) + op.qty * op.price
      if (amount % qty !== 0) throw new Error(`移動平均単価が割り切れない: ${amount}/${qty}`)
      lots = [{ qty, price: amount / qty }]
    }
    const balance = lots.length ? lots : [{ qty: 0, price: 0 }]
    const lines = Math.max(op.kind === 'out' ? outLines.length : 1, balance.length)
    for (let j = 0; j < lines; j++) {
      const inCells: Cell[] =
        op.kind !== 'out' && j === 0 ? [op.qty, op.price, op.qty * op.price] : [null, null, null]
      const o = outLines[j]
      const outCells: Cell[] = o
        ? [o.qty, num(`${g}-op${j}`, o.price, g), num(`${g}-oa${j}`, o.qty * o.price, g)]
        : [null, null, null]
      // 払出が複数行にわたるときは、残高を最後の行にそろえる
      const offset = op.kind === 'out' ? lines - balance.length : 0
      const b = j >= offset ? balance[j - offset] : undefined
      // 前月繰越の行の残高は資料として表示する
      const balCells: Cell[] = !b
        ? [null, null, null]
        : op.kind === 'open'
          ? [b.qty, b.price, b.qty * b.price]
          : [num(`${g}-bq${j}`, b.qty, g), num(`${g}-bp${j}`, b.price, g), num(`${g}-ba${j}`, b.qty * b.price, g)]
      rows.push([j === 0 ? op.date : null, j === 0 ? label : null, ...inCells, ...outCells, ...balCells])
    }
  })
  const endingQty = lots.reduce((s, l) => s + l.qty, 0)
  const endingAmount = lots.reduce((s, l) => s + l.qty * l.price, 0)
  return { rows, cogs, sales, endingQty, endingAmount }
}

export function buildInventoryWorksheet(
  meta: { id: string; title: string; item: string },
  ops: InventoryOp[],
  method: 'fifo' | 'average',
): Worksheet {
  const r = buildInventoryRows(ops, method)
  const methodName = method === 'fifo' ? '先入先出法' : '移動平均法'
  const yen = (n: number) => n.toLocaleString('ja-JP')
  const desc = ops.map((op) =>
    op.kind === 'open'
      ? `${op.date} 前月繰越 ${op.qty}個 @${yen(op.price)}円`
      : op.kind === 'in'
        ? `${op.date} 仕入 ${op.qty}個 @${yen(op.price)}円`
        : `${op.date} 売上 ${op.qty}個 @${yen(op.salePrice)}円（売価）`,
  )
  return {
    id: meta.id,
    part: '第2問',
    topicId: 'vouchers-books',
    title: meta.title,
    maxScore: 10,
    blocks: [
      {
        type: 'text',
        text: `${meta.item}の次の取引について、${methodName}により商品有高帳の空欄を埋め、あわせて売上原価・売上総利益・月末の残高を答えなさい。取引ごとにすべて正しい場合に正解とする。`,
      },
      { type: 'list', items: desc },
      {
        type: 'table',
        caption: `商品有高帳（${methodName}）${meta.item}`,
        header: ['日付', '摘要', '受入 数量', '単価', '金額', '払出 数量', '単価', '金額', '残高 数量', '単価', '金額'],
        rows: r.rows,
      },
      {
        type: 'table',
        header: ['項目', '金額'],
        rows: [
          ['売上原価', num('inv-cogs', r.cogs, 'inv-cogs')],
          ['売上総利益', num('inv-gp', r.sales - r.cogs, 'inv-gp')],
          ['月末の残高（金額）', num('inv-end', r.endingAmount, 'inv-end')],
        ],
      },
    ],
    explanation: [
      method === 'fifo'
        ? '先入先出法: 先に受け入れた商品から順に払い出す。単価の異なる在庫は行を分けて記入する。'
        : '移動平均法: 仕入のたびに（残高金額＋受入金額）÷（残高数量＋受入数量）で平均単価を計算し直す。',
      `売上原価 ${yen(r.cogs)}円（払出金額の合計）、売上高 ${yen(r.sales)}円、売上総利益 ${yen(r.sales - r.cogs)}円`,
      `月末の残高 ${r.endingQty}個・${yen(r.endingAmount)}円`,
    ],
  }
}
