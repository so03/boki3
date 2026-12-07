import { describe, expect, it } from 'vitest'
import { buildInventoryRows, type InventoryOp } from './inventory'

describe('商品有高帳', () => {
  it('先入先出法', () => {
    const ops: InventoryOp[] = [
      { date: '4/1', kind: 'open', qty: 20, price: 100 },
      { date: '4/5', kind: 'in', qty: 30, price: 110 },
      { date: '4/12', kind: 'out', qty: 40, salePrice: 150 },
      { date: '4/20', kind: 'in', qty: 20, price: 120 },
      { date: '4/25', kind: 'out', qty: 15, salePrice: 160 },
    ]
    const r = buildInventoryRows(ops, 'fifo')
    expect(r.cogs).toBe(2000 + 2200 + 1100 + 600)
    expect(r.sales).toBe(8400)
    expect(r.endingAmount).toBe(1800)
  })
  it('移動平均法', () => {
    const ops: InventoryOp[] = [
      { date: '5/1', kind: 'open', qty: 40, price: 200 },
      { date: '5/8', kind: 'in', qty: 60, price: 250 },
      { date: '5/15', kind: 'out', qty: 70, salePrice: 350 },
      { date: '5/22', kind: 'in', qty: 50, price: 246 },
      { date: '5/28', kind: 'out', qty: 50, salePrice: 360 },
    ]
    const r = buildInventoryRows(ops, 'average')
    expect(r.cogs).toBe(16100 + 12000)
    expect(r.endingAmount).toBe(7200)
  })
})
