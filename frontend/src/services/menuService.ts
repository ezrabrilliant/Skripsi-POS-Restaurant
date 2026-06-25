// ============================================================
// menuService — "loket" untuk Katalog Menu
// ============================================================
//
// Loket yang mengurus daftar menu yang dijual. Halaman Kasir memakai daftar ini
// untuk menampilkan menu; halaman Menu (khusus pemilik) memakainya untuk
// menambah, mengubah, atau menonaktifkan menu, varian, dan paket.
//
// Isi file:
//   Melihat   — list, byId, detail
//   Mengubah  — upsert (simpan), create, update, deactivate, reactivate
//   Tambahan  — costHistory (riwayat modal), uploadImage (foto menu)
//
// Istilah:
//   - "varian" = pilihan di dalam satu menu, mis. Ayam Dada / Paha.
//   - "paket"  = menu gabungan beberapa item, mis. nasi + ayam + minum.
//   - "modal" (cost) = harga pokok / HPP, untuk hitung laba. Hanya pemilik.

import api from '@/lib/api'
import type {
  ApiResponse,
  Menu,
  MenuCostMovementView,
  MenuUpsertPayload,
  StockType,
  SubOptions,
} from '@/types'

export interface ListMenuQuery {
  activeOnly?: boolean
  // Kalau true, tampilkan SEMUA menu termasuk yang disembunyikan dari kasir
  // (mis. stok bahan yang dipakai paket/varian). Bawaannya (Kasir/publik) hanya
  // menu yang memang tampil di Kasir.
  includeHidden?: boolean
  category?: string
  includeStock?: boolean
  includePopularity?: boolean
}

export interface CreateMenuPayload {
  name: string
  category: string
  price: number
  stockType: StockType
  minStock?: number
  imageUrl?: string | null
  subOptions?: SubOptions
  isActive?: boolean
}

export type UpdateMenuPayload = Partial<CreateMenuPayload>

export const menuService = {
  // --- Melihat -----------------------------------------------

  // Daftar menu. Bisa minta sekalian info stok dan tingkat laris (popularity).
  list: async (query: ListMenuQuery = {}): Promise<Menu[]> => {
    const params: Record<string, string> = {}
    if (query.activeOnly !== undefined) params.activeOnly = String(query.activeOnly)
    if (query.includeHidden) params.includeHidden = 'true'
    if (query.category) params.category = query.category
    if (query.includeStock) params.includeStock = 'true'
    if (query.includePopularity) params.includePopularity = 'true'
    const res = await api.get<ApiResponse<{ menus: Menu[] }>>('/menus', { params })
    return res.data.data.menus
  },

  // Detail satu menu.
  byId: async (id: number): Promise<Menu> => {
    const res = await api.get<ApiResponse<{ menu: Menu }>>(`/menus/${id}`)
    return res.data.data.menu
  },

  // Sama seperti byId, tapi namanya lebih jelas: ambil menu lengkap dengan varian
  // dan paketnya. Dipakai form halaman Menu saat mengedit menu yang sudah ada.
  detail: async (id: number): Promise<Menu> => {
    const res = await api.get<ApiResponse<{ menu: Menu }>>(`/menus/${id}`)
    return res.data.data.menu
  },

  // --- Mengubah ----------------------------------------------

  // Simpan menu sekaligus varian & paketnya. Tanpa id = bikin menu baru; ada id =
  // mengubah menu yang sudah ada. Dipakai form halaman Menu.
  upsert: async (payload: MenuUpsertPayload, id?: number): Promise<Menu> => {
    const res =
      id === undefined
        ? await api.post<ApiResponse<{ menu: Menu }>>('/menus', payload)
        : await api.put<ApiResponse<{ menu: Menu }>>(`/menus/${id}`, payload)
    return res.data.data.menu
  },

  // Bikin menu baru (versi sederhana, tanpa varian/paket).
  create: async (payload: CreateMenuPayload): Promise<Menu> => {
    const res = await api.post<ApiResponse<{ menu: Menu }>>('/menus', payload)
    return res.data.data.menu
  },

  // Ubah menu yang sudah ada (versi sederhana).
  update: async (id: number, payload: UpdateMenuPayload): Promise<Menu> => {
    const res = await api.put<ApiResponse<{ menu: Menu }>>(`/menus/${id}`, payload)
    return res.data.data.menu
  },

  // Nonaktifkan menu (sembunyikan dari penjualan, tapi datanya tetap ada).
  deactivate: async (id: number): Promise<Menu> => {
    const res = await api.delete<ApiResponse<{ menu: Menu }>>(`/menus/${id}`)
    return res.data.data.menu
  },

  // Aktifkan lagi menu yang tadi dinonaktifkan.
  reactivate: async (id: number): Promise<Menu> => {
    const res = await api.post<ApiResponse<{ menu: Menu }>>(`/menus/${id}/reactivate`)
    return res.data.data.menu
  },

  // --- Tambahan ----------------------------------------------

  // Riwayat perubahan modal/HPP sebuah menu. Hanya pemilik. Dipakai panel
  // "Riwayat Modal" di halaman Menu.
  costHistory: async (id: number): Promise<MenuCostMovementView[]> => {
    const res = await api.get<ApiResponse<{ movements: MenuCostMovementView[] }>>(`/menus/${id}/cost-history`)
    return res.data.data.movements
  },

  // Unggah foto menu. Mengembalikan alamat gambar untuk disimpan ke menu.
  uploadImage: async (file: File, name: string): Promise<{ imageUrl: string }> => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('name', name)
    const res = await api.post<ApiResponse<{ imageUrl: string }>>(
      '/menus/upload-image',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )
    return res.data.data
  },
}
