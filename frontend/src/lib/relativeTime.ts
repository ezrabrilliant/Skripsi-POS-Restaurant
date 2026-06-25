// Helper waktu relatif untuk kolom "Terakhir di-stok" di halaman Stok, mis.
// "5 menit lalu". Kasar saja — untuk POS, presisi detik tidak penting. Untuk
// tanggal lengkap pakai formatDateTime dari utils.ts.

/** "baru saja / N menit/jam/hari/bulan lalu / belum pernah" (Indonesian). */
export function relativeTime(iso: string | null): string {
  if (!iso) return 'belum pernah'
  const then = new Date(iso).getTime()
  const diffMs = Date.now() - then
  if (diffMs < 60_000) return 'baru saja'
  const menit = Math.floor(diffMs / 60_000)
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  if (jam < 24) return `${jam} jam lalu`
  const hari = Math.floor(jam / 24)
  if (hari < 30) return `${hari} hari lalu`
  const bulan = Math.floor(hari / 30)
  return `${bulan} bulan lalu`
}

/**
 * Apakah `iso` jatuh di tanggal yang sama dengan `ref` (default: sekarang), menurut
 * jam lokal perangkat? Dipakai untuk cek "sudah opname hari ini?". Sengaja dibanding
 * per komponen tanggal (bukan potong teks UTC) supaya tidak meleset di sekitar tengah malam.
 */
export function isSameLocalDate(iso: string | null, ref: Date = new Date()): boolean {
  if (!iso) return false
  const d = new Date(iso)
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  )
}
