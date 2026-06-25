// Mirror backend `settlements/variance.ts`. Cash membandingkan fisik laci dengan
// (penjualan cash + modal awal); non-cash tetap fisik vs system.

/** Pembanding (expected) untuk satu metode pembayaran. */
export function settlementExpected(
  code: string,
  system: number,
  openingCashTotal: number,
): number {
  return code === 'cash' ? system + openingCashTotal : system
}

// Batas atas nominal uang per metode = 10 juta rupiah.
export const MAX_SETTLEMENT_COUNT = 10000000

/** Rapikan input uang ke rentang aman 0..MAX: tolak minus & nominal kelewat besar. */
export function clampCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.min(Math.round(value), MAX_SETTLEMENT_COUNT)
}
