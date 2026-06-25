// Sumber-kebenaran semua queryKey TanStack Query.
// Sebelumnya queryKey ditulis sebagai string mentah yang diduplikasi di banyak file
// (rawan salah-ketik + sumber bug stale-cache). Dipusatkan di sini.
//
// queryKey bertingkat seperti alamat folder: dari umum -> spesifik.
// invalidateQueries dengan key induk (mis. transactions.all = ['transactions'])
// otomatis mencakup semua turunannya (byTable / openTakeaway / openToday).
export const queryKeys = {
  menusPos: ['menus', 'pos'] as const,
  // Daftar menu TERMASUK SKU porsi tersembunyi (posVisible=false) - khusus lookup stok
  // untuk cap di cart row + sisa stok pilihan di picker. Sub-key dari ['menus','pos']
  // supaya ikut ter-invalidate saat invalidateAfterOrderChange (prefix match).
  menusStockReference: ['menus', 'pos', 'stock-reference'] as const,
  // Detail 1 menu LENGKAP (incl catalog: optionGroups/variants/paketComponents)
  // lewat menuService.detail. Dipakai VariantPickerModal saat menu dari list belum
  // bawa catalog + NestedVariantLoader (paket -> sub-picker varian).
  // Catatan: pakai kata 'menu' (TUNGGAL), beda dari menusPos ('menus' jamak) -
  // jangan disamakan; ini alamat cache tersendiri.
  // contoh: queryKeys.menuDetail(60) -> ['menu', 'detail', 60].
  menuDetail: (menuId: number) => ['menu', 'detail', menuId] as const,
  activeShifts: ['shifts', 'active'] as const,
  cashierDashboard: ['cashierDashboard'] as const,
  waiterDashboard: ['waiterDashboard'] as const,
  // Laporan owner (analitik). Di-invalidate setelah pembayaran supaya angka laporan ikut segar.
  ownerReport: ['ownerReport'] as const,
  // Master metode pembayaran AKTIF (owner-configurable). Dipakai PaymentModal.
  paymentMethodsActive: ['paymentMethods', 'active'] as const,
  // Pengaturan aplikasi (PB1 toggle + identitas resto). Dipakai PaymentModal untuk preview pajak + struk.
  appSettings: ['settings'] as const,
  // --- Stok porsi (halaman Stok) ---
  // Daftar semua stok porsi. Halaman Stok & tab-nya pakai key yang SAMA supaya
  // sekali ambil dipakai bersama (cache hit, tak fetch dua kali).
  portionStocks: ['portionStocks'] as const,
  // Detail 1 stok + riwayat pergerakannya (untuk drawer riwayat per item).
  // contoh: queryKeys.portionStockDetail(12) -> ['portionStock', 12].
  portionStockDetail: (menuId: number) => ['portionStock', menuId] as const,
  // Key induk semua detail di atas. Dipakai untuk menyegarkan SELURUH riwayat sekaligus
  // setelah aksi stok (restock/opname/barang-masuk batch bisa menyentuh banyak item).
  portionStockDetailAll: ['portionStock'] as const,
  // Status "sudah opname hari ini?" (dipakai pengingat opname untuk kasir/waiter).
  opnameStatus: ['opname-status'] as const,
  // Daftar tunggu meja (antrian yang masih menunggu). Auto-refresh berkala agar antar
  // perangkat (waiter/kasir) lihat daftar yang sama.
  waitingList: ['waitingList'] as const,
  transactions: {
    all: ['transactions'] as const,
    // contoh: queryKeys.transactions.byTable(5)
    // hasil: ['transactions', 'byTable', 5].
    byTable: (tableNumber: number | null) => ['transactions', 'byTable', tableNumber] as const,
    openTakeaway: ['transactions', 'openTakeaway'] as const,
    openToday: ['transactions', 'open-today'] as const,
    // Transaksi yang sudah dibayar pada 1 tanggal (untuk ringkasan serah terima shift).
    // contoh: queryKeys.transactions.paidToday('2026-06-16').
    paidToday: (date: string) => ['transactions', 'paid-today', date] as const,
    // Detail 1 transaksi (TUNGGAL). contoh: queryKeys.transactions.detail(42) -> ['transaction', 42].
    // Catatan: pakai 'transaction' (TUNGGAL) - alamat cache tersendiri, beda dari 'transactions' (jamak).
    detail: (transactionId: number) => ['transaction', transactionId] as const,
    // Daftar Tx terbuka system-wide untuk menurunkan sumber-merge dari 1 target (PaymentModal).
    openMergeSourcesOf: (transactionId: number) =>
      ['transactions', 'open-merge-source-of', transactionId] as const,
  },
}
