// ============================================================
// settingsService — "loket" untuk Pengaturan Toko
// ============================================================
//
// Loket yang mengurus satu lembar pengaturan milik warung: pajak (PB1), identitas
// (nama, alamat, jam buka, logo), dan aturan stok. Semua pegawai boleh membaca;
// hanya pemilik yang boleh mengubah.
//
// Isi file:
//   get               — baca semua pengaturan
//   getPublicIdentity — baca identitas toko tanpa perlu login (untuk halaman Login)
//   update            — ubah pengaturan (pemilik)
//   uploadLogo        — unggah logo toko (pemilik)
//
// Istilah:
//   - "PB1" = pajak restoran. Bisa dimatikan/dinyalakan, dan bisa diatur siapa
//     yang menanggung: dibebankan ke pelanggan, atau ditanggung warung.

import api from '@/lib/api'
import type { ApiResponse } from '@/types'

// Semua pengaturan toko yang dibaca layar.
export interface AppSettings {
  taxEnabled: boolean
  taxRate: number // dalam persen
  // true = pajak dibebankan ke pelanggan; false = ditanggung warung (mengurangi laba).
  taxChargedToCustomer: boolean
  restaurantName: string
  restaurantAddress: string | null
  openingHours: string | null
  restaurantPhone: string | null
  restaurantLogoUrl: string | null
  // Kelipatan wajib saat menambah stok pagi (mis. 5).
  restockMultiple: number
  // Batas stok dianggap "menipis" (untuk peringatan).
  lowStockThreshold: number
  timezone: string
  // Jam mulai shift pagi, jam pergantian pagi→malam, dan jam berakhir shift malam.
  shiftPagiStart: string
  shiftChangeover: string
  shiftMalamEnd: string
  updatedAt: string
  updatedById: number | null
}

// Pengaturan yang boleh diubah. Semua opsional — kirim hanya yang berubah.
export interface UpdateSettingsInput {
  taxEnabled?: boolean
  taxRate?: number
  taxChargedToCustomer?: boolean
  restaurantName?: string
  restaurantAddress?: string | null
  openingHours?: string | null
  restaurantPhone?: string | null
  restaurantLogoUrl?: string | null
  restockMultiple?: number
  lowStockThreshold?: number
  timezone?: string
  shiftPagiStart?: string
  shiftChangeover?: string
  shiftMalamEnd?: string
}

// Identitas toko yang boleh dilihat tanpa login (mis. di halaman Login & struk).
export interface PublicIdentity {
  restaurantName: string
  restaurantAddress: string | null
  openingHours: string | null
  restaurantPhone: string | null
  restaurantLogoUrl: string | null
}

export const settingsService = {
  // Baca semua pengaturan toko.
  get: async (): Promise<AppSettings> => {
    const res = await api.get<ApiResponse<{ settings: AppSettings }>>('/settings')
    return res.data.data.settings
  },

  // Baca identitas toko tanpa perlu login. Dipakai halaman Login (yang belum punya
  // tiket masuk) untuk menampilkan nama & logo warung.
  getPublicIdentity: async (): Promise<PublicIdentity> => {
    const res = await api.get<ApiResponse<{ identity: PublicIdentity }>>('/settings/public')
    return res.data.data.identity
  },

  // Ubah pengaturan (hanya pemilik). Kirim hanya field yang berubah.
  update: async (input: UpdateSettingsInput): Promise<AppSettings> => {
    const res = await api.patch<ApiResponse<{ settings: AppSettings }>>('/settings', input)
    return res.data.data.settings
  },

  // Unggah logo toko (hanya pemilik). Mengembalikan alamat gambar untuk disimpan
  // lewat update() ke restaurantLogoUrl.
  uploadLogo: async (file: File): Promise<{ imageUrl: string }> => {
    const formData = new FormData()
    formData.append('file', file)
    const res = await api.post<ApiResponse<{ imageUrl: string }>>(
      '/settings/logo',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )
    return res.data.data
  },
}
