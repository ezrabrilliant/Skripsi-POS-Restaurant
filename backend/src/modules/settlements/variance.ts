// Helper murni perhitungan rekonsiliasi settlement.
// REV (cash reconciliation): metode tunai (code === 'cash') membandingkan fisik laci
// dengan (penjualan cash + modal awal hari ini). Non-tunai tetap fisik vs system murni.
// Diskriminator 'cash' = konvensi project (sama dengan fitur kembalian).

/** Nilai pembanding (expected) untuk satu metode pembayaran. */
export function methodExpected(
  code: string,
  system: number,
  openingCashTotal: number,
): number {
  return code === 'cash' ? system + openingCashTotal : system;
}

/** Selisih = fisik (counted) − expected. */
export function methodVariance(
  code: string,
  counted: number,
  system: number,
  openingCashTotal: number,
): number {
  return counted - methodExpected(code, system, openingCashTotal);
}

/** Satu baris hitungan per metode bayar pada setoran. */
export interface SettlementCountRow {
  paymentMethodCode: string;
  counted: number;
  system: number;
}

/**
 * Terapkan hasil hitung baru (dari owner saat edit) ke baris setoran yang sudah ada.
 *   - Hanya mengubah `counted`; `system` (penjualan dari transaksi) TIDAK disentuh.
 *   - Metode yang tidak disebut di `counts` mempertahankan counted lamanya.
 *   - Code di `counts` yang tidak ada di setoran diabaikan (tidak menambah baris).
 * Selisih dihitung ulang belakangan dari hasil ini (lihat methodVariance).
 */
export function applyCountsUpdate(
  existingRows: SettlementCountRow[],
  counts: Record<string, number>,
): SettlementCountRow[] {
  return existingRows.map((row) => ({
    paymentMethodCode: row.paymentMethodCode,
    system: row.system,
    counted: counts[row.paymentMethodCode] ?? row.counted,
  }));
}
