// ============================================================
// billService — "loket" untuk Tagihan operasional bulanan
// ============================================================
//
// Loket yang mengurus catatan tagihan rutin warung (listrik, air, sewa, parkir,
// kebersihan). Dipakai pemilik untuk mencatat pengeluaran bulanan, yang nanti
// ikut mengurangi laba di laporan. Hanya pemilik yang boleh.
//
// Isi file:
//   list   — daftar tagihan (bisa disaring per bulan / tahun / jenis)
//   byId   — detail satu tagihan
//   create — catat tagihan baru
//   update — ubah tagihan
//   delete — hapus tagihan

import api from '@/lib/api'
import type { ApiResponse, Bill, BillCategory } from '@/types'

export interface CreateBillPayload {
  month: string
  category: BillCategory
  amount: number
  note?: string | null
}

export type UpdateBillPayload = Partial<CreateBillPayload>

export interface ListBillsQuery {
  month?: string
  year?: string
  category?: BillCategory
}

export const billService = {
  // Daftar tagihan, bisa disaring per bulan / tahun / jenis.
  list: async (query: ListBillsQuery = {}): Promise<Bill[]> => {
    const res = await api.get<ApiResponse<{ bills: Bill[] }>>('/bills', { params: query })
    return res.data.data.bills
  },

  // Detail satu tagihan.
  byId: async (id: number): Promise<Bill> => {
    const res = await api.get<ApiResponse<{ bill: Bill }>>(`/bills/${id}`)
    return res.data.data.bill
  },

  // Catat tagihan baru (bulan + jenis + jumlah).
  create: async (payload: CreateBillPayload): Promise<Bill> => {
    const res = await api.post<ApiResponse<{ bill: Bill }>>('/bills', payload)
    return res.data.data.bill
  },

  // Ubah tagihan yang sudah ada.
  update: async (id: number, payload: UpdateBillPayload): Promise<Bill> => {
    const res = await api.put<ApiResponse<{ bill: Bill }>>(`/bills/${id}`, payload)
    return res.data.data.bill
  },

  // Hapus tagihan.
  delete: async (id: number): Promise<{ id: number; month: string; category: BillCategory }> => {
    const res = await api.delete<
      ApiResponse<{ deleted: { id: number; month: string; category: BillCategory } }>
    >(`/bills/${id}`)
    return res.data.data.deleted
  },
}
