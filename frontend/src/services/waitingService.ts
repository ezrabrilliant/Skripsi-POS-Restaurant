// ============================================================
// waitingService — "loket" untuk Daftar Tunggu (antrean tamu)
// ============================================================
//
// Loket yang mengurus tamu yang sedang antre meja. Saat layar perlu mencatat
// tamu baru, memanggil mereka ke meja, atau membatalkan antrean, ia minta loket
// ini yang mengetuk server.
//
// Isi file:
//   list   — daftar tamu yang sedang menunggu
//   add    — catat tamu baru yang antre (nama + jumlah orang)
//   seat   — panggil tamu lalu dudukkan di meja
//   cancel — batalkan antrean (tamu pergi / tidak jadi)

import api from '@/lib/api'
import type { ApiResponse, WaitingEntry } from '@/types'

export interface CreateWaitingPayload {
  name: string
  partySize: number
  note?: string
}

export const waitingService = {
  // Daftar tamu yang sedang antre.
  list: async (): Promise<WaitingEntry[]> => {
    const res = await api.get<ApiResponse<{ entries: WaitingEntry[] }>>('/waiting')
    return res.data.data.entries
  },

  // Catat tamu baru yang antre (nama + jumlah orang + catatan opsional).
  add: async (payload: CreateWaitingPayload): Promise<WaitingEntry> => {
    const res = await api.post<ApiResponse<{ entry: WaitingEntry }>>('/waiting', payload)
    return res.data.data.entry
  },

  // Panggil tamu lalu dudukkan di meja tertentu.
  seat: async (id: number, tableNumber: number): Promise<WaitingEntry> => {
    const res = await api.post<ApiResponse<{ entry: WaitingEntry }>>(`/waiting/${id}/seat`, {
      tableNumber,
    })
    return res.data.data.entry
  },

  // Batalkan antrean (tamu pergi atau tidak jadi).
  cancel: async (id: number): Promise<WaitingEntry> => {
    const res = await api.post<ApiResponse<{ entry: WaitingEntry }>>(`/waiting/${id}/cancel`, {})
    return res.data.data.entry
  },
}
