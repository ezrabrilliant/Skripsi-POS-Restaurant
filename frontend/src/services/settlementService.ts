// ============================================================
// settlementService — "loket" untuk Setoran akhir hari (Tutup Kasir)
// ============================================================
//
// Loket yang mengurus penghitungan uang di akhir hari: membandingkan jumlah uang
// yang DIHITUNG kasir dengan jumlah yang TERCATAT sistem, per metode bayar.
// Pemilik & kasir boleh melihat; hanya pemilik yang menyetujui (review).
//
// Isi file:
//   preview — lihat rekap suatu hari sebelum disetor
//   create  — kasir menyetor hasil hitungan uang
//   list    — daftar setoran
//   byId    — detail satu setoran
//   update  — pemilik mengoreksi hasil hitung uang fisik (counted)
//   review  — pemilik menyetujui setoran
//
// Istilah:
//   - "setoran" (settlement) = rekap akhir hari yang disetor kasir.
//   - "selisih" (variance) = jumlah hitungan kasir dikurangi catatan sistem.

import api from '@/lib/api'
import type {
  ApiResponse,
  Settlement,
  SettlementPreview,
  SettlementStatus,
} from '@/types'

export interface CreateSettlementPayload {
  // Tanggal bisnis (YYYY-MM-DD). Rekap dikumpulkan per tanggal (bukan per shift),
  // supaya semua shift di hari itu jadi satu setoran.
  date: string
  // Jumlah uang yang dihitung kasir per metode bayar,
  // mis. { cash: 500000, qris: 200000 }.
  counts: Record<string, number>
  // Catatan tambahan. Belum dipakai — disiapkan untuk nanti.
  note?: string | null
}

export interface ListSettlementsQuery {
  date?: string
  month?: string
  cashierId?: number
  status?: SettlementStatus
}

export const settlementService = {
  // Lihat rekap suatu hari (uang menurut sistem per metode) sebelum kasir menyetor.
  preview: async (date: string): Promise<SettlementPreview> => {
    const res = await api.get<ApiResponse<{ preview: SettlementPreview }>>(
      '/settlements/preview',
      { params: { date } },
    )
    return res.data.data.preview
  },

  // Kasir menyetor hasil hitungan uangnya. Server menghitung selisihnya dari catatan.
  create: async (payload: CreateSettlementPayload): Promise<Settlement> => {
    const res = await api.post<ApiResponse<{ settlement: Settlement }>>('/settlements', payload)
    return res.data.data.settlement
  },

  // Daftar setoran, bisa disaring per tanggal / bulan / kasir / status.
  list: async (query: ListSettlementsQuery = {}): Promise<Settlement[]> => {
    const res = await api.get<ApiResponse<{ settlements: Settlement[] }>>('/settlements', {
      params: query,
    })
    return res.data.data.settlements
  },

  // Detail satu setoran.
  byId: async (id: number): Promise<Settlement> => {
    const res = await api.get<ApiResponse<{ settlement: Settlement }>>(`/settlements/${id}`)
    return res.data.data.settlement
  },

  // Pemilik mengoreksi hasil hitung uang fisik (counted) per metode. Hanya owner.
  // Setelah diedit, setoran otomatis berstatus "direview" oleh owner itu.
  update: async (id: number, counts: Record<string, number>): Promise<Settlement> => {
    const res = await api.put<ApiResponse<{ settlement: Settlement }>>(
      `/settlements/${id}`,
      { counts },
    )
    return res.data.data.settlement
  },

  // Pemilik menyetujui setoran (menandainya sudah diperiksa).
  review: async (id: number): Promise<Settlement> => {
    const res = await api.put<ApiResponse<{ settlement: Settlement }>>(
      `/settlements/${id}/review`,
    )
    return res.data.data.settlement
  },
}
