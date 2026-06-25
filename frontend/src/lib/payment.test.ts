import { describe, it, expect } from 'vitest'
import type { Transaction } from '@/types'
import { planTablePayment } from './payment'

// Bikin pesanan tiruan seperlunya saja. planTablePayment cuma membaca id, tableNumber,
// createdAt, dan payments — field lain diisi default lalu di-cast supaya tes ringkas.
function makeOrder(fields: {
  id: number
  tableNumber?: number | null
  createdAt: string
  paid?: boolean
}): Transaction {
  return {
    id: fields.id,
    tableNumber: fields.tableNumber ?? 1,
    status: 'open',
    createdAt: fields.createdAt,
    payments: fields.paid ? [{ id: fields.id }] : [],
  } as unknown as Transaction
}

describe('planTablePayment', () => {
  it('meja kosong -> null (tidak ada yang dibayar)', () => {
    expect(planTablePayment([])).toBeNull()
  })

  it('belum ada pembayaran -> pesanan tertua jadi induk, sisanya kandidat, boleh gabung', () => {
    const orders = [
      makeOrder({ id: 2, createdAt: '2026-06-21T10:05:00Z' }),
      makeOrder({ id: 1, createdAt: '2026-06-21T10:00:00Z' }),
      makeOrder({ id: 3, createdAt: '2026-06-21T10:10:00Z' }),
    ]
    expect(planTablePayment(orders)).toEqual({
      targetTransactionId: 1,
      targetTableNumber: 1,
      candidateSourceIds: [2, 3],
      allowCombine: true,
    })
  })

  it('ada pesanan dibayar sebagian -> lanjutkan tagihan itu, tanpa kandidat & tanpa gabung', () => {
    const orders = [
      makeOrder({ id: 1, createdAt: '2026-06-21T10:00:00Z' }),
      makeOrder({ id: 2, createdAt: '2026-06-21T10:05:00Z', paid: true }),
    ]
    expect(planTablePayment(orders)).toEqual({
      targetTransactionId: 2,
      targetTableNumber: 1,
      candidateSourceIds: [],
      allowCombine: false,
    })
  })
})
