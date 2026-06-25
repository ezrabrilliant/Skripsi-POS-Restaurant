// Keputusan saat tombol "Bayar (Semua)" satu meja ditekan: pesanan mana yang jadi
// tagihan utama, pesanan mana yang ikut digabung, dan boleh-tidaknya tombol "Gabung
// Meja Lain" tampil. Dikumpulkan DI SINI sebagai fungsi murni (tanpa React/query)
// supaya usePosData tetap ringkas + gampang dites, dan supaya halaman lain (mis.
// Riwayat) bisa memakai aturan yang SAMA kalau nanti perlu.
//
// Aturannya (disalin apa adanya dari perilaku lama handlePayTable):
//   - Meja kosong (tak ada pesanan terbuka)     -> null, tidak ada yang dibayar.
//   - Salah satu pesanan sudah dibayar sebagian -> lanjutkan tagihan ITU saja, tidak
//     boleh gabung (meja yang sudah dicicil terkunci dari penggabungan).
//   - Belum ada pembayaran sama sekali          -> pesanan TERTUA jadi induk, sisanya
//     jadi kandidat gabung, dan tombol "Gabung Meja Lain" boleh tampil.
//
// Penjelasan alur untuk pemula: docs/penjelasan-kode/ALUR-CART-PEMBAYARAN.md.

import type { Transaction } from '@/types'
import { isPartiallyPaid } from './tableStatus'

export interface TablePaymentPlan {
  /** Pesanan yang dibuka jendela Pembayaran sebagai tagihan utama. */
  targetTransactionId: number
  /** Meja tagihan itu (untuk tombol Gabung + judul jendela). null = bungkus. */
  targetTableNumber: number | null
  /** Pesanan lain SE-meja yang ikut digabung & dibayar bersama (default tercentang). */
  candidateSourceIds: number[]
  /** Boleh tampilkan tombol "Gabung Meja Lain"? Hanya saat bayar 1 meja penuh & belum dicicil. */
  allowCombine: boolean
}

// Hitung rencana pembayaran satu meja dari daftar pesanan terbuka di meja itu.
// Mengembalikan null kalau memang tidak ada yang bisa dibayar (meja kosong).
export function planTablePayment(activeOrders: Transaction[]): TablePaymentPlan | null {
  // Meja kosong: tidak ada yang bisa dibayar.
  if (activeOrders.length === 0) {
    return null
  }

  // Urutkan pesanan dari yang paling lama -> paling baru, supaya pemilihan induk
  // (pesanan tertua) selalu konsisten.
  const ordersOldestFirst = [...activeOrders].sort((orderA, orderB) =>
    orderA.createdAt.localeCompare(orderB.createdAt),
  )

  // Meja sedang dibayar sebagian -> lanjutkan tagihan itu saja, tidak boleh gabung.
  const partlyPaidOrder = ordersOldestFirst.find((order) => isPartiallyPaid(order))
  if (partlyPaidOrder) {
    return {
      targetTransactionId: partlyPaidOrder.id,
      targetTableNumber: partlyPaidOrder.tableNumber,
      candidateSourceIds: [],
      allowCombine: false,
    }
  }

  // Belum ada pembayaran sama sekali: pesanan tertua jadi induk, sisanya jadi kandidat
  // gabung. Ini SATU-SATUNYA jalur yang boleh menampilkan tombol "Gabung Meja Lain".
  const targetOrder = ordersOldestFirst[0]!
  const candidateSourceIds = ordersOldestFirst.slice(1).map((order) => order.id)
  return {
    targetTransactionId: targetOrder.id,
    targetTableNumber: targetOrder.tableNumber,
    candidateSourceIds,
    allowCombine: true,
  }
}
