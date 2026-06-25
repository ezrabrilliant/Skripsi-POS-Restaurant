// ============================================================
// shiftService — "loket" untuk Shift (sesi kerja kasir)
// ============================================================
//
// Loket yang mengurus buka & tutup kas. Satu shift = dari kasir membuka kas
// (mengisi modal awal) sampai menutupnya. Di sistem ini shift dianggap milik
// bersama: kapan pun, biasanya cuma ada SATU shift yang sedang buka.
//
// Isi file:
//   openShift       — buka kas (isi modal awal + pilih pagi/malam)
//   getActiveShifts — lihat shift yang sedang buka
//   closeShift      — tutup kas
//   listShifts      — daftar riwayat shift
//
// Istilah:
//   - "modal awal" = uang tunai di laci saat mulai (untuk kembalian).
//   - "shift pagi / malam" = sesi kerja pagi atau malam.

import api from '@/lib/api'
import type { Shift, ShiftType, ApiResponse } from '@/types'

export interface OpenShiftPayload {
  type: ShiftType
  openingCash: number
}

export const shiftService = {
  // Kasir membuka kas: mengisi modal awal + memilih shift pagi/malam.
  openShift: async (payload: OpenShiftPayload): Promise<Shift> => {
    const res = await api.post<ApiResponse<{ shift: Shift }>>('/shifts/open', payload)
    return res.data.data.shift
  },

  // Ambil semua shift yang sedang buka. Biasanya:
  //   - kosong: belum ada yang membuka kas
  //   - satu  : keadaan normal
  //   - dua   : pergantian shift menumpuk — salah satunya perlu ditutup
  getActiveShifts: async (): Promise<Shift[]> => {
    const res = await api.get<ApiResponse<{ shifts: Shift[] }>>('/shifts/active')
    return res.data.data.shifts
  },

  // Tutup kas. Pemilik boleh menutup shift siapa pun; kasir hanya shiftnya sendiri.
  //   - mode 'final' (biasa): tutup penuh; ditolak kalau masih ada pesanan belum dibayar.
  //   - mode 'handover': pergantian shift; tidak ditahan oleh pesanan yang belum dibayar.
  closeShift: async (shiftId: number, mode: 'final' | 'handover' = 'final'): Promise<Shift> => {
    const res = await api.post<ApiResponse<{ shift: Shift }>>(`/shifts/${shiftId}/close`, { mode })
    return res.data.data.shift
  },

  // Daftar riwayat shift, bisa disaring per tanggal / kasir / status (buka/tutup).
  listShifts: async (params?: {
    date?: string
    cashierId?: number
    status?: 'open' | 'closed'
  }): Promise<Shift[]> => {
    const res = await api.get<ApiResponse<{ shifts: Shift[] }>>('/shifts', { params })
    return res.data.data.shifts
  },
}
