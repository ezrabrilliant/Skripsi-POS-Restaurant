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
  activeShifts: ['shifts', 'active'] as const,
  cashierDashboard: ['cashierDashboard'] as const,
  transactions: {
    all: ['transactions'] as const,
    // contoh: queryKeys.transactions.byTable(5)
    // hasil: ['transactions', 'byTable', 5].
    byTable: (tableNumber: number | null) => ['transactions', 'byTable', tableNumber] as const,
    openTakeaway: ['transactions', 'openTakeaway'] as const,
    openToday: ['transactions', 'open-today'] as const,
  },
}
