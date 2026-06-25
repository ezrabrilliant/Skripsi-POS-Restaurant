// Penyaring riwayat tutup kasir (tanpa React/query). Backend mengirim SEMUA setoran;
// di sini kita pilih yang masuk rentang tanggal + status yang dipilih kasir. Ditaruh
// terpisah sebagai fungsi murni supaya gampang diuji dan halaman tinggal memanggil.

import type { Settlement, SettlementStatus } from '@/types'

export interface SettlementHistoryFilter {
  // Rentang tanggal (format 'YYYY-MM-DD'), dua-duanya inklusif.
  fromDate: string
  toDate: string
  // 'all' = semua status; selain itu hanya status yang dipilih.
  status: SettlementStatus | 'all'
}

// Ambil bagian tanggal saja dari nilai tanggal setoran. Backend mengirim tanggal
// lengkap seperti "2026-06-16T00:00:00.000Z"; kita cukup "2026-06-16" untuk dibandingkan
// dengan input filter. Tanggal format ISO bisa dibandingkan langsung sebagai teks.
function toIsoDay(dateValue: string): string {
  return dateValue.slice(0, 10)
}

// Saring daftar setoran sesuai rentang tanggal + status. Urutan asli (terbaru dulu dari
// backend) dipertahankan.
export function filterSettlements(
  settlements: Settlement[],
  filter: SettlementHistoryFilter,
): Settlement[] {
  return settlements.filter((settlement) => {
    const settlementDay = toIsoDay(settlement.date)
    const insideDateRange =
      settlementDay >= filter.fromDate && settlementDay <= filter.toDate
    const matchesStatus = filter.status === 'all' || settlement.status === filter.status
    return insideDateRange && matchesStatus
  })
}
