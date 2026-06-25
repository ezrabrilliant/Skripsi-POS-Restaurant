// Bantuan rentang tanggal untuk filter halaman (Riwayat, Tutup Kasir, dll). Murni —
// tanpa React. Semua tanggal pakai teks 'YYYY-MM-DD' menurut kalender lokal perangkat
// (bukan UTC), supaya cocok dengan tampilan kalender di layar.

export type DateRangeTemplateKey = 'today' | 'week' | 'month' | '3month'

// Pilihan rentang cepat (tombol chip). Dihitung mundur dari hari ini.
export const DATE_RANGE_TEMPLATES: { key: DateRangeTemplateKey; label: string }[] = [
  { key: 'today', label: 'Hari Ini' },
  { key: 'week', label: '1 Minggu' },
  { key: 'month', label: '1 Bulan' },
  { key: '3month', label: '3 Bulan' },
]

// Ubah satu tanggal jadi teks 'YYYY-MM-DD' menurut kalender lokal.
export function localISODate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Tambah/kurang sejumlah hari dari sebuah tanggal (kurang = pakai angka negatif).
// Mengembalikan tanggal BARU, tidak mengubah yang asli.
export function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

// Hitung rentang "mundur dari hari ini": ujung 'sampai' = hari ini (referenceDate),
// ujung 'dari' digeser ke belakang sesuai pilihan. referenceDate bisa diisi untuk tes.
export function templateRange(
  key: DateRangeTemplateKey,
  referenceDate: Date = new Date(),
): { from: string; to: string } {
  const to = new Date(referenceDate)
  const from = new Date(referenceDate)
  if (key === 'week') {
    from.setDate(from.getDate() - 7)
  } else if (key === 'month') {
    from.setMonth(from.getMonth() - 1)
  } else if (key === '3month') {
    from.setMonth(from.getMonth() - 3)
  }
  // 'today' → 'from' tetap = hari ini.
  return {
    from: localISODate(from),
    to: localISODate(to),
  }
}
