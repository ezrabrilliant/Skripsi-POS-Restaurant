// Status meja TIDAK disimpan di tabel tersendiri - selalu DIHITUNG dari daftar
// transaksi. Semua perhitungan "meja ini lagi apa" dikumpulkan DI SINI sebagai
// fungsi murni (tanpa React/query) supaya usePosData tetap ringkas + gampang dites.
//
// Fungsi deriveTableStatus di bawah TIDAK menghasilkan warna. Yang dihasilkan cuma
// daftar: "meja nomor berapa saja yang masuk tiap keadaan" -
//   - terisi (punya pesanan berdiri sendiri)            -> occupiedTableNumbers
//   - sudah ada pembayaran (dibayar sebagian)           -> partialPaidTableNumbers
//   - sudah dikosongkan (semua pesanannya pindah ke meja lain) -> mergedAwayTableNumbers
//   - penerima gabungan (menampung pesanan meja lain)   -> mergedTargetTableNumbers
// Warnanya diputuskan BELAKANGAN di CartPanel: ia cek "meja ini ada di daftar mana?"
// lalu pilih warna. Penjelasan lengkap + contoh: docs ALUR-CART-PEMBAYARAN.md §4.
//
// Penjelasan alur untuk pemula: docs/penjelasan-kode/ALUR-CART-PEMBAYARAN.md.

import type { Transaction } from '@/types'

// SATU sumber kebenaran: transaksi "baru dibayar sebagian" = masih TERBUKA (status 'open', belum lunas) 
// tapi sudah ada minimal 1 pembayaran tercatat. Dipakai untuk
// menandai meja merah (picker /pos + TablesPage) supaya kasir tidak lupa ada tagihan
// yang sudah dibayar sebagian lalu ditinggal.
export function isPartiallyPaid(transaction: Transaction): boolean {
  return transaction.status === 'open' && transaction.payments.length > 0
}

// Aturan kunci pembayaran per-pesanan: begitu SATU pesanan di meja sudah DICICIL
// (dibayar sebagian), pesanan LAIN di meja itu tidak boleh ikut dibayar sebagian.
// Kalau dibiarkan, meja punya >1 tagihan parsial dan tombol "Bayar Semua" jadi
// ambigu (cuma menampilkan riwayat pesanan pertama -> bug). Pesanan yang dicicil
// itu SENDIRI tetap boleh dilanjut sampai lunas, makanya dikecualikan. Pesanan yang
// sudah LUNAS keluar dari daftar (status 'paid'), jadi tidak ikut mengunci -> bayar
// terpisah antar pelanggan (split bill) tetap jalan.
export function isPerOrderPayLocked(order: Transaction, ordersOnTable: Transaction[]): boolean {
  const someOrderPartiallyPaid = ordersOnTable.some(isPartiallyPaid)
  return someOrderPartiallyPaid && !isPartiallyPaid(order)
}

export interface TableStatusInput {
  // Semua transaksi dineIn yang masih terbuka hari ini (system-wide).
  openDineInToday: Transaction[]
  // Pesanan berdiri-sendiri milik meja yang sedang dipilih (hasil listByTable).
  activeOrders: Transaction[]
  // Meja yang sedang dipilih kasir; null kalau bukan dineIn atau belum pilih meja.
  selectedTableNumber: number | null
}

export interface MergedInGroup {
  tableNumber: number
  orders: Transaction[]
}

export interface TableStatusResult {
  // Penanda untuk picker meja (system-wide):
  occupiedTableNumbers: Set<number>
  partialPaidTableNumbers: Set<number>
  mergedAwayTableNumbers: Set<number>
  mergedTargetTableNumbers: Set<number>
  // Detail untuk meja yang sedang dipilih kasir:
  mergedAwayOrders: Transaction[]
  isSelectedTableMergedAway: boolean
  mergedTargetTransactionId: number | null
  mergedTargetTableNumber: number | null
  // Untuk meja TUJUAN: pesanan meja LAIN (beda nomor) yang menempel, dikelompokkan per
  // meja sumber. Hanya gabungan ANTAR-meja — ditampilkan "Digabung dari Meja X".
  mergedInGroups: MergedInGroup[]
  // Daftar pesanan yang ditampilkan untuk meja terpilih, sudah menyatu + terurut by waktu:
  // pesanan berdiri-sendiri + pesanan SE-meja yang digabung untuk satu pembayaran. Tampil
  // sebagai Pesanan #1, #2 biasa (tanpa pemisah "Digabung dari Meja X" yang membingungkan
  // karena meja sumber = meja tujuan).
  tableOrders: Transaction[]
  // Meja terpilih dibayar sebagian di level MEJA (bukan per-pesanan): ada pesanan induk
  // yang sudah ada pembayarannya DAN menampung pesanan lain se-meja yang digabung ke dia.
  // Dipakai untuk menaruh badge "Dibayar sebagian" di header Meja, bukan di satu pesanan.
  tableLevelPartiallyPaid: boolean
}

// meja nomor berapa saja yang masuk keadaan X
// Misal deriveTableStatus menghitung:
// occupiedTableNumbers     = {2,3,4,5,6,7,8,9}
// partialPaidTableNumbers  = {6,7,9}
// mergedTargetTableNumbers = {2,7}
// mergedAwayTableNumbers   = {}   (kosong)

export function deriveTableStatus({
  openDineInToday,
  activeOrders,
  selectedTableNumber,
}: TableStatusInput): TableStatusResult {

  // meja yang terisi
  const occupiedTableNumbers = new Set<number>()
  // dibayar sebagian
  const partialPaidTableNumbers = new Set<number>()
  for (const transaction of openDineInToday) {
    if (transaction.tableNumber === null || transaction.mergedIntoId !== null) {
      continue
    }
    occupiedTableNumbers.add(transaction.tableNumber)
    if (isPartiallyPaid(transaction)) {
      partialPaidTableNumbers.add(transaction.tableNumber)
    }
  }

  // 3. Meja yang SEMUA pesanannya sudah digabung ke meja lain (tak punya pesanan
  //    berdiri sendiri lagi) -> ditandai khusus (merah + ikon rantai) lalu read-only.
  const mergedAwayTableNumbers = new Set<number>()
  for (const transaction of openDineInToday) {
    if (transaction.tableNumber === null || transaction.mergedIntoId === null) {
      continue
    }
    const tableStillHasStandaloneOrder = openDineInToday.some(
      (other) => other.tableNumber === transaction.tableNumber && other.mergedIntoId === null,
    )
    if (!tableStillHasStandaloneOrder) {
      mergedAwayTableNumbers.add(transaction.tableNumber)
    }
  }

  // 3b. Meja TUJUAN gabungan ANTAR-meja: meja yang salah satu pesanannya MENERIMA pesanan
  //     pindahan dari meja LAIN (beda nomor). Ditandai ikon rantai ORANYE di picker.
  //     PENTING: gabungan SE-meja (mis. bayar sebagian 1 meja yang menggabung pesanannya
  //     sendiri) TIDAK dihitung di sini — meja itu cukup ditandai "dibayar sebagian", bukan
  //     "tujuan gabungan" (kalau dihitung, ikonnya jadi rantai padahal bukan gabungan meja).
  const mergedTargetTableNumbers = new Set<number>()
  for (const source of openDineInToday) {
    if (source.mergedIntoId === null) {
      continue
    }
    const target = openDineInToday.find((candidate) => candidate.id === source.mergedIntoId)
    if (target == null || target.tableNumber === null) {
      continue
    }
    if (source.tableNumber !== target.tableNumber) {
      mergedTargetTableNumbers.add(target.tableNumber)
    }
  }

  // 4. Detail "sudah digabung" untuk meja yang sedang dipilih: pesanan-pesanannya
  //    (read-only) + transaksi induk tujuan tempat mereka digabung (untuk tombol
  //    Bayar -> buka modal tujuan).
  const mergedAwayOrders =
    selectedTableNumber !== null
      ? openDineInToday.filter(
          (transaction) =>
            transaction.tableNumber === selectedTableNumber && transaction.mergedIntoId !== null,
        )
      : []
  // Meja terpilih "sudah digabung": tak ada pesanan berdiri sendiri (activeOrders
  // kosong) tapi ada pesanan yang sudah di-merge ke meja lain.
  const isSelectedTableMergedAway = activeOrders.length === 0 && mergedAwayOrders.length > 0
  const mergedTargetTransactionId = mergedAwayOrders[0]?.mergedIntoId ?? null
  const mergedTargetTransaction =
    mergedTargetTransactionId !== null
      ? openDineInToday.find((transaction) => transaction.id === mergedTargetTransactionId) ?? null
      : null
  const mergedTargetTableNumber = mergedTargetTransaction?.tableNumber ?? null

  // 5. Pesanan yang sudah di-merge ke salah satu pesanan meja ini, dikelompokkan per meja
  //    sumber. Lalu DIPISAH dua: gabungan ANTAR-meja vs gabungan SE-meja.
  const allMergedInGroups = groupMergedInChildren(openDineInToday, activeOrders)
  // Gabungan ANTAR-meja (mis. Meja 7 dibayar di Meja 1) -> tetap tampil "Digabung dari Meja X".
  const mergedInGroups = allMergedInGroups.filter(
    (group) => group.tableNumber !== selectedTableNumber,
  )
  // Gabungan SE-meja: pesanan meja ini sendiri yang digabung untuk satu pembayaran. Tidak
  // masuk akal ditampilkan "Digabung dari Meja (diri sendiri)", jadi dileburkan ke daftar
  // pesanan meja.
  const sameTableMergedOrders = allMergedInGroups
    .filter((group) => group.tableNumber === selectedTableNumber)
    .flatMap((group) => group.orders)

  // 6. Daftar pesanan meja yang menyatu: berdiri-sendiri + se-meja yang digabung, terurut
  //    by waktu buat supaya penomoran Pesanan #1, #2 konsisten seperti sebelum ada pembayaran.
  const tableOrders = [...activeOrders, ...sameTableMergedOrders].sort((orderA, orderB) =>
    orderA.createdAt.localeCompare(orderB.createdAt),
  )

  // 7. Dibayar sebagian di level MEJA: ada pesanan induk yang sudah ada pembayarannya DAN
  //    menampung pesanan lain se-meja (tagihan gabungan se-meja). Beda dari "bayar
  //    per-pesanan" (pesanan dibayar sendiri tanpa menggabung pesanan lain).
  const tableLevelPartiallyPaid = activeOrders.some(
    (order) =>
      order.payments.length > 0 &&
      sameTableMergedOrders.some((child) => child.mergedIntoId === order.id),
  )

  return {
    occupiedTableNumbers,
    partialPaidTableNumbers,
    mergedAwayTableNumbers,
    mergedTargetTableNumbers,
    mergedAwayOrders,
    isSelectedTableMergedAway,
    mergedTargetTransactionId,
    mergedTargetTableNumber,
    mergedInGroups,
    tableOrders,
    tableLevelPartiallyPaid,
  }
}

// Pesanan meja LAIN yang menempel ke salah satu pesanan meja tujuan, dikelompokkan
// per meja sumber. Grup diurut by nomor meja; pesanan dalam grup diurut by waktu buat.
function groupMergedInChildren(
  openDineInToday: Transaction[],
  activeOrders: Transaction[],
): MergedInGroup[] {
  const targetStandaloneOrderIds = new Set(activeOrders.map((order) => order.id))
  const mergedInChildren = openDineInToday.filter(
    (transaction) =>
      transaction.mergedIntoId !== null && targetStandaloneOrderIds.has(transaction.mergedIntoId),
  )

  const groups: MergedInGroup[] = []
  for (const child of mergedInChildren) {
    if (child.tableNumber === null) {
      continue
    }
    const existingGroup = groups.find((group) => group.tableNumber === child.tableNumber)
    if (existingGroup) {
      existingGroup.orders.push(child)
    } else {
      groups.push({
        tableNumber: child.tableNumber,
        orders: [child],
      })
    }
  }

  groups.sort((groupA, groupB) => groupA.tableNumber - groupB.tableNumber)
  for (const group of groups) {
    group.orders.sort((orderA, orderB) => orderA.createdAt.localeCompare(orderB.createdAt))
  }
  return groups
}
