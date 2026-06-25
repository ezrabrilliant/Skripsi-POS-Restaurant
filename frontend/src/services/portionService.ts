// ============================================================
// portionService — "loket" untuk Stok Porsi
// ============================================================
//
// Loket yang mengurus stok yang dihitung per porsi (mis. ayam, nasi). Dipakai
// halaman Stok untuk melihat sisa, menambah stok pagi, mencatat barang masuk
// dadakan, dan opname (mencocokkan catatan dengan jumlah fisik).
//
// Isi file:
//   list           — daftar stok porsi
//   detail         — detail satu stok + riwayat perubahannya
//   restockMorning — tambah stok rutin pagi (jumlahnya kelipatan 5)
//   emergencyIn    — barang masuk dadakan di tengah hari
//   opname         — cocokkan jumlah fisik dengan catatan
//   markHabis      — tandai satu stok jadi habis (0)
//   opnameStatus   — cek apakah opname hari ini sudah dilakukan
//
// Istilah:
//   - "opname" = menghitung barang fisik lalu mencocokkannya dengan catatan sistem.
//   - "restock" = menambah stok.

import api from '@/lib/api'
import type { ApiResponse, PortionStockView, PortionStockDetail } from '@/types'

export interface ListPortionQuery {
  category?: string
  lowStock?: boolean
}

export interface RestockMorningItem {
  menuId: number
  qty: number
}

export interface RestockMorningPayload {
  items: RestockMorningItem[]
}

export interface EmergencyInPayload {
  menuId: number
  qty: number
  note?: string
}

export interface OpnameItem {
  menuId: number
  qtyFisik: number
}

export interface OpnamePayload {
  items: OpnameItem[]
  note?: string
}

export interface OpnameStatus {
  doneToday: boolean
  lastOpnameAt: string | null
}

export const portionService = {
  // Daftar stok porsi. Bisa disaring per kategori, atau hanya yang stoknya menipis.
  list: async (query: ListPortionQuery = {}): Promise<PortionStockView[]> => {
    const params: Record<string, string> = {}
    if (query.category) params.category = query.category
    if (query.lowStock) params.lowStock = 'true'
    const res = await api.get<ApiResponse<{ stocks: PortionStockView[] }>>(
      '/stocks/portion',
      { params },
    )
    return res.data.data.stocks
  },

  // Detail satu stok + riwayat perubahannya (default 20 baris terakhir).
  detail: async (menuId: number, limit = 20): Promise<PortionStockDetail> => {
    const res = await api.get<ApiResponse<{ stock: PortionStockDetail }>>(
      `/stocks/portion/${menuId}`,
      { params: { limit } },
    )
    return res.data.data.stock
  },

  // Tambah stok rutin pagi hari. Jumlah tiap item harus kelipatan 5.
  restockMorning: async (payload: RestockMorningPayload): Promise<PortionStockView[]> => {
    const res = await api.post<ApiResponse<{ stocks: PortionStockView[] }>>(
      '/stocks/portion/restock-morning',
      payload,
    )
    return res.data.data.stocks
  },

  // Barang masuk dadakan di tengah hari (mis. kiriman tambahan dari pemasok).
  emergencyIn: async (payload: EmergencyInPayload): Promise<PortionStockView> => {
    const res = await api.post<ApiResponse<{ stock: PortionStockView }>>(
      '/stocks/portion/emergency-in',
      payload,
    )
    return res.data.data.stock
  },

  // Opname: kirim jumlah fisik hasil hitungan; server mencatat selisihnya dari catatan.
  opname: async (payload: OpnamePayload): Promise<PortionStockView[]> => {
    const res = await api.post<ApiResponse<{ stocks: PortionStockView[] }>>(
      '/stocks/portion/opname',
      payload,
    )
    return res.data.data.stocks
  },

  // Tandai satu stok jadi habis (0) — mis. saat barang mendadak ludes.
  markHabis: async (menuId: number, note?: string): Promise<PortionStockView> => {
    const res = await api.post<ApiResponse<{ stock: PortionStockView }>>(
      `/stocks/portion/${menuId}/mark-habis`,
      { note },
    )
    return res.data.data.stock
  },

  // Cek apakah opname untuk hari ini sudah dilakukan (untuk pengingat).
  opnameStatus: async (): Promise<OpnameStatus> => {
    const res = await api.get<ApiResponse<OpnameStatus>>('/stocks/portion/opname-status')
    return res.data.data
  },
}
