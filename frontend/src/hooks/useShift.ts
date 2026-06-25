// Connector shift tunggal (pola sama useStock).
//
// Satu tempat mengambil daftar shift aktif dari server + menyediakan turunan siap
// pakai. Semua yang butuh info shift (POS, Beranda kasir/pelayan, gate overdue,
// reminder pergantian, Tutup Kasir, serah terima) cukup memanggil useShift() — tidak
// query getActiveShifts sendiri-sendiri lagi, jadi tidak ada "beda-beda antar halaman".
//
// Pembagian tugas: lib/shift.ts = hitungan murni (pickShiftToSettle, splitActiveShifts);
// useShift = yang mengambil data lalu memanggilnya.

import { useQuery } from '@tanstack/react-query'
import { shiftService } from '@/services/shiftService'
import { useAuthStore } from '@/stores/authStore'
import { queryKeys } from '@/lib/queryKeys'
import { splitActiveShifts } from '@/lib/shift'

export function useShift() {
  const { user } = useAuthStore()

  // Semua shift yang masih terbuka (system-wide). Disegarkan otomatis tiap 25 detik +
  // tiap halaman dibuka, supaya status shift tidak basi.
  const { data: activeShifts = [], isLoading } = useQuery({
    queryKey: queryKeys.activeShifts,
    queryFn: () => shiftService.getActiveShifts(),
    refetchOnMount: 'always',
  })

  // Alur normal pakai satu shift aktif. Kalau pas ada tepat 1, simpan; selain itu null.
  const singleActiveShift = activeShifts.length === 1 ? activeShifts[0]! : null
  // Shift milik pengguna yang sedang login vs shift kasir lain.
  const { mine: myActiveShift, others: otherActiveShifts } = splitActiveShifts(
    activeShifts,
    user?.id,
  )
  // Shift yang masih terbuka padahal harinya sudah lewat -> harus ditutup dulu.
  const overdueShift = activeShifts.find((shift) => shift.isOverdue) ?? null

  return {
    activeShifts,
    isLoading,
    singleActiveShift,
    myActiveShift,
    otherActiveShifts,
    overdueShift,
  }
}
