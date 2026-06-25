// ============================================================
// bankService — "loket" untuk daftar Bank (data master)
// ============================================================
//
// Loket yang mengurus daftar bank yang dipakai saat bayar non-tunai (mis. kartu
// EDC atau transfer). Hanya pemilik yang boleh mengubahnya.
//
// Catatan: bank tidak pernah benar-benar dihapus — hanya "dinonaktifkan". Begini
// supaya transaksi lama yang terlanjur memakai bank itu tetap bisa dibaca saat
// pemeriksaan.
//
// Isi file:
//   list       — daftar bank (bawaannya hanya yang aktif)
//   byId       — detail satu bank
//   create     — tambah bank baru
//   update     — ubah nama / status aktif
//   deactivate — nonaktifkan (ini "hapus" versi amannya)
//   reactivate — aktifkan lagi

import api from '@/lib/api'
import type { ApiResponse, BankView } from '@/types'

export interface CreateBankInput {
  name: string
}

export interface UpdateBankInput {
  name?: string
  isActive?: boolean
}

export const bankService = {
  // Daftar bank. Bawaannya hanya yang aktif; isi includeInactive untuk ikut yang nonaktif.
  list: async (includeInactive = false): Promise<BankView[]> => {
    const params = includeInactive ? { includeInactive: 'true' } : undefined
    const res = await api.get<ApiResponse<{ banks: BankView[] }>>('/banks', { params })
    return res.data.data.banks
  },

  // Detail satu bank.
  byId: async (id: number): Promise<BankView> => {
    const res = await api.get<ApiResponse<{ bank: BankView }>>(`/banks/${id}`)
    return res.data.data.bank
  },

  // Tambah bank baru.
  create: async (input: CreateBankInput): Promise<BankView> => {
    const res = await api.post<ApiResponse<{ bank: BankView }>>('/banks', input)
    return res.data.data.bank
  },

  // Ubah nama atau status aktif sebuah bank.
  update: async (id: number, input: UpdateBankInput): Promise<BankView> => {
    const res = await api.patch<ApiResponse<{ bank: BankView }>>(`/banks/${id}`, input)
    return res.data.data.bank
  },

  // Nonaktifkan bank. Inilah "hapus" yang aman: datanya tetap ada supaya transaksi
  // lama yang memakainya tidak rusak. Cuma pintasan dari update(isActive=false).
  deactivate: async (id: number): Promise<BankView> => {
    return bankService.update(id, { isActive: false })
  },

  // Aktifkan lagi bank yang tadi dinonaktifkan.
  reactivate: async (id: number): Promise<BankView> => {
    return bankService.update(id, { isActive: true })
  },
}
