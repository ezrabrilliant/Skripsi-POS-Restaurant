// ============================================================
// paymentMethodService — "loket" untuk Metode Pembayaran
// ============================================================
//
// Loket yang mengurus daftar cara bayar yang muncul di jendela Pembayaran (tunai,
// QRIS, kartu, transfer, dll). Semua pegawai boleh melihat; hanya pemilik yang
// boleh menambah, mengubah, atau mengatur urutannya.
//
// Catatan: metode tidak pernah benar-benar dihapus — cuma dinyalakan/dimatikan,
// supaya transaksi lama yang memakainya tetap terbaca.
//
// Isi file:
//   Melihat  — list, byId
//   Mengubah — create, update, toggleActive
//   Bank     — assignBank, unassignBank (bank apa saja yang boleh untuk metode ini)
//   Urutan   — reorder (urutan tampil di jendela Pembayaran)

import api from '@/lib/api'
import type { ApiResponse, PaymentMethodView } from '@/types'

// Daftar ikon yang boleh dipakai untuk metode bayar. Harus sama persis dengan
// daftar yang diizinkan server.
export const ALLOWED_PAYMENT_ICONS = [
  'Banknote',
  'CreditCard',
  'QrCode',
  'Bike',
  'Truck',
  'ArrowLeftRight',
  'Wallet',
  'Smartphone',
] as const

export type PaymentIconName = (typeof ALLOWED_PAYMENT_ICONS)[number]

export interface CreatePaymentMethodInput {
  code: string
  label: string
  colorHex: string
  iconName: PaymentIconName
  requiresBank: boolean
  allowDineIn: boolean
  allowTakeaway: boolean
  displayOrder?: number
  bankIds: number[]
}

export interface UpdatePaymentMethodInput {
  label?: string
  colorHex?: string
  iconName?: PaymentIconName
  requiresBank?: boolean
  allowDineIn?: boolean
  allowTakeaway?: boolean
  displayOrder?: number
}

export interface ReorderPaymentMethodEntry {
  id: number
  displayOrder: number
}

export const paymentMethodService = {
  // --- Melihat -----------------------------------------------

  // Daftar metode bayar. Bawaannya hanya yang aktif; isi includeInactive untuk
  // ikut yang dimatikan.
  list: async (includeInactive = false): Promise<PaymentMethodView[]> => {
    const params = includeInactive ? { includeInactive: 'true' } : undefined
    const res = await api.get<ApiResponse<{ paymentMethods: PaymentMethodView[] }>>(
      '/payment-methods',
      { params },
    )
    return res.data.data.paymentMethods
  },

  // Detail satu metode bayar.
  byId: async (id: number): Promise<PaymentMethodView> => {
    const res = await api.get<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      `/payment-methods/${id}`,
    )
    return res.data.data.paymentMethod
  },

  // --- Mengubah ----------------------------------------------

  // Tambah metode bayar baru.
  create: async (input: CreatePaymentMethodInput): Promise<PaymentMethodView> => {
    const res = await api.post<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      '/payment-methods',
      input,
    )
    return res.data.data.paymentMethod
  },

  // Ubah metode bayar (nama, warna, ikon, dll).
  update: async (id: number, input: UpdatePaymentMethodInput): Promise<PaymentMethodView> => {
    const res = await api.patch<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      `/payment-methods/${id}`,
      input,
    )
    return res.data.data.paymentMethod
  },

  // Nyalakan / matikan metode bayar (ini "hapus" yang aman).
  toggleActive: async (id: number, isActive: boolean): Promise<PaymentMethodView> => {
    const res = await api.patch<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      `/payment-methods/${id}/toggle-active`,
      { isActive },
    )
    return res.data.data.paymentMethod
  },

  // --- Bank --------------------------------------------------

  // Izinkan satu bank untuk metode ini (mis. kartu boleh lewat bank A).
  assignBank: async (methodId: number, bankId: number): Promise<PaymentMethodView> => {
    const res = await api.post<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      `/payment-methods/${methodId}/banks/${bankId}`,
    )
    return res.data.data.paymentMethod
  },

  // Cabut izin satu bank dari metode ini.
  unassignBank: async (methodId: number, bankId: number): Promise<PaymentMethodView> => {
    const res = await api.delete<ApiResponse<{ paymentMethod: PaymentMethodView }>>(
      `/payment-methods/${methodId}/banks/${bankId}`,
    )
    return res.data.data.paymentMethod
  },

  // --- Urutan ------------------------------------------------

  // Atur ulang urutan tampil metode bayar di jendela Pembayaran.
  reorder: async (ordered: ReorderPaymentMethodEntry[]): Promise<PaymentMethodView[]> => {
    const res = await api.post<ApiResponse<{ paymentMethods: PaymentMethodView[] }>>(
      '/payment-methods/reorder',
      { ordered },
    )
    return res.data.data.paymentMethods
  },
}
