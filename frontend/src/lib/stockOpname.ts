// Hitungan & aturan murni untuk halaman Stok (porsi). Tidak menyentuh server atau
// React sama sekali — cuma main angka. Dipisah dari tampilan supaya gampang dibaca
// pemula dan bisa diuji sendiri.
//
// Pembagian tugas (rasa Laravel): file ini = "helper/Service" kecil; hook
// features/stock/useStockData.ts yang mengambil data lalu memanggil fungsi-fungsi di
// sini. View (PortionStockTab) tinggal menampilkan hasilnya.

import type { PortionStockView, StockType } from '@/types'

// =====================================================================
// Ringkasan daftar stok
// =====================================================================

/** Berapa item yang stoknya RENDAH (di bawah/menyentuh batas minimum). */
export function countLowStock(stocks: PortionStockView[]): number {
  return stocks.filter((stock) => stock.isLow).length
}

/** Hitung jumlah item per tipe stok: porsi (dilacak) / ikut-menu-lain / tidak-dilacak.
 *  Dipakai untuk angka kecil di samping tombol filter tipe. */
export function countStockTypes(stocks: PortionStockView[]): Record<StockType, number> {
  const counts: Record<StockType, number> = { portion: 0, linked: 0, nonStock: 0 }
  for (const stock of stocks) {
    counts[stock.stockType]++
  }
  return counts
}

/** Hanya item yang stoknya benar-benar dilacak (punya PortionStock).
 *  Modal Restock & Opname hanya boleh mengisi item jenis ini. */
export function onlyPortionStocks(stocks: PortionStockView[]): PortionStockView[] {
  return stocks.filter((stock) => stock.stockType === 'portion')
}

/** Saring daftar mengikuti tipe-tipe yang sedang dipilih di filter. */
export function filterByStockTypes(
  stocks: PortionStockView[],
  selectedTypes: Set<StockType>,
): PortionStockView[] {
  return stocks.filter((stock) => selectedTypes.has(stock.stockType))
}

/** Status satu baris stok untuk pewarnaan & filter: habis / rendah / aman.
 *  Qty null = stok tidak dilacak → dianggap "aman" (tak perlu diwaspadai). */
export function stockLevelStatus(stock: PortionStockView): 'habis' | 'rendah' | 'aman' {
  if (stock.currentQty == null) return 'aman'
  if (stock.currentQty <= 0) return 'habis'
  if (stock.isLow) return 'rendah'
  return 'aman'
}

// =====================================================================
// Validasi sebelum kirim ke server
// =====================================================================
// Pola: tiap fungsi mengembalikan { items, error }. Kalau `error` terisi, JANGAN
// kirim — cukup tampilkan pesannya ke kasir. Kalau sukses, `items` sudah rapi.

export interface RestockValidation {
  items: { menuId: number; qty: number }[]
  error: string | null
}

/** Periksa input "Restock Pagi": minimal 1 item terisi dengan qty lebih dari 0.
 *  Qty bebas — tidak harus kelipatan 5. Sistem hanya MENYARANKAN kelipatan 5 lewat
 *  angka pre-fill, bukan mewajibkan. `qtyByMenu` = peta menuId → qty yang diketik kasir. */
export function validateRestockItems(
  qtyByMenu: Record<number, number>,
): RestockValidation {
  const items = Object.entries(qtyByMenu)
    .filter(([, qty]) => qty > 0)
    .map(([menuId, qty]) => ({ menuId: Number(menuId), qty }))

  if (items.length === 0) {
    return { items: [], error: 'Isi minimal 1 item dengan qty lebih dari 0' }
  }
  return { items, error: null }
}

export interface OpnameValidation {
  items: { menuId: number; qtyFisik: number }[]
  error: string | null
}

/** Periksa input "Opname": ambil item yang qty fisiknya diisi (boleh 0, tidak boleh
 *  kosong). Kolom yang dibiarkan kosong berarti tidak dicek, jadi dilewati. */
export function validateOpnameItems(
  qtyFisikByMenu: Record<number, number | ''>,
): OpnameValidation {
  const items = Object.entries(qtyFisikByMenu)
    .filter(([, qty]) => qty !== '' && qty !== undefined && Number(qty) >= 0)
    .map(([menuId, qty]) => ({ menuId: Number(menuId), qtyFisik: Number(qty) }))

  if (items.length === 0) {
    return { items: [], error: 'Isi minimal 1 item qty fisik' }
  }
  return { items, error: null }
}

/** Periksa qty "Barang Masuk" darurat: harus bilangan bulat minimal 1.
 *  Mengembalikan pesan error, atau null kalau valid. */
export function validateEmergencyQty(qty: string): string | null {
  const qtyNumber = Number(qty)
  if (!Number.isInteger(qtyNumber) || qtyNumber < 1) {
    return 'Qty harus bilangan bulat minimal 1'
  }
  return null
}
