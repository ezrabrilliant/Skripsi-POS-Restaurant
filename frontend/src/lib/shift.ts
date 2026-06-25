// Hitungan murni soal SHIFT (tanpa React/query). Dikumpulkan di sini supaya semua
// halaman menyimpulkan status shift dengan cara yang SAMA - tidak "beda-beda" antar
// halaman. Connector yang mengambil datanya: hooks/useShift.ts.

import type { Shift, Transaction } from '@/types'

// Pilih "shift yang perlu ditutup/disetor" - satu sumber kebenaran yang dipakai
// halaman Tutup Kasir supaya tidak beda dari gate POS & panel Beranda.
//
// Urutan prioritas:
//   1. Ada shift yang masih TERBUKA (mungkin sudah lewat hari/overdue) -> itu yang
//      harus ditutup dulu. Berlaku untuk owner (tak punya shift sendiri) maupun kasir.
//   2. Tidak ada yang terbuka -> pakai shift TERAKHIR (recent), untuk kasus menyetor
//      hari yang sudah ditutup tapi belum disetor.
//   3. Tidak ada keduanya -> null (memang tak ada yang perlu diproses).
export function pickShiftToSettle(active: Shift[], recent: Shift[]): Shift | null {
  if (active.length > 0) return active[0]
  return recent.length > 0 ? recent[0] : null
}

// Pisahkan daftar shift aktif jadi "shift milikku" (dibuka pengguna yang sedang login)
// vs "shift kasir lain". Dipakai Beranda kasir + alur serah terima.
export function splitActiveShifts(
  activeShifts: Shift[],
  currentUserId: number | undefined,
): { mine: Shift | null; others: Shift[] } {
  const mine = activeShifts.find((shift) => shift.cashierId === currentUserId) ?? null
  const others = activeShifts.filter((shift) => shift.cashierId !== currentUserId)
  return {
    mine,
    others,
  }
}

// Ringkasan kondisi shift untuk layar SERAH TERIMA: apa yang sedang berjalan + apa yang
// sudah dibayar hari ini. Supaya kasir yang take over langsung paham sisa kerjaan +
// uang yang sudah masuk. Fungsi murni - dipanggil hooks/useShiftHandover.ts.
export interface HandoverSummary {
  // Tiap pesanan yang masih berjalan: meja + isi item (ringkas) + nilainya.
  ongoingOrders: { tableNumber: number; itemsLabel: string; subtotal: number }[]
  ongoingTotal: number
  // Transaksi yang sudah dibayar hari ini.
  paidTotal: number
  paidCount: number
  // Uang yang sudah diterima, dikelompokkan per kasir yang mencatat pembayaran.
  paidByCashier: { name: string; total: number }[]
}

export function summarizeHandover(
  openDineInOrders: Transaction[],
  paidTransactions: Transaction[],
): HandoverSummary {
  // Pesanan berjalan: hanya yang berdiri sendiri (belum digabung) supaya tidak dobel.
  // Diurut per meja, lalu per waktu buat.
  const standaloneOrders = openDineInOrders
    .filter((order) => order.tableNumber !== null && order.mergedIntoId === null)
    .sort((orderA, orderB) => {
      if (orderA.tableNumber !== orderB.tableNumber) {
        return (orderA.tableNumber ?? 0) - (orderB.tableNumber ?? 0)
      }
      return orderA.createdAt.localeCompare(orderB.createdAt)
    })

  const ongoingOrders = standaloneOrders.map((order) => {
    // Nilai dihitung dari subtotal item - bukan order.total, karena pesanan yang belum
    // dibayar total-nya masih 0 (total baru dihitung saat pembayaran).
    const subtotal = order.items.reduce((sum, item) => sum + item.subtotal, 0)
    const itemsLabel =
      order.items.length > 0
        ? order.items.map((item) => `${item.qty}× ${item.menuName}`).join(', ')
        : 'Tidak ada item'
    return {
      tableNumber: order.tableNumber!,
      itemsLabel,
      subtotal,
    }
  })
  const ongoingTotal = ongoingOrders.reduce((sum, order) => sum + order.subtotal, 0)

  // Sudah dibayar: total + jumlah transaksi + pecah per kasir (dari tiap pembayaran).
  const paidTotal = paidTransactions.reduce((sum, transaction) => sum + transaction.total, 0)
  const totalByCashier = new Map<string, number>()
  for (const transaction of paidTransactions) {
    for (const payment of transaction.payments) {
      const name = payment.recordedByName || 'Tidak diketahui'
      totalByCashier.set(name, (totalByCashier.get(name) ?? 0) + payment.amount)
    }
  }
  const paidByCashier = [...totalByCashier.entries()]
    .map(([name, total]) => ({
      name,
      total,
    }))
    .sort((cashierA, cashierB) => cashierB.total - cashierA.total)

  return {
    ongoingOrders,
    ongoingTotal,
    paidTotal,
    paidCount: paidTransactions.length,
    paidByCashier,
  }
}
