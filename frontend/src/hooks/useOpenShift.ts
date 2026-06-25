// ============================================================
// useOpenShift — connector "Buka Kasir / Serah-terima"
// ============================================================
// Dipakai lintas-fitur (POS, Beranda Kasir, Riwayat) lewat komponen OpenShiftDialog.
// Semua "otak"-nya ada di sini; dialog tinggal menampilkan. Dua alur:
//   - Belum ada shift terbuka  → BUKA kasir biasa.
//   - Sudah ada shift terbuka  → SERAH-TERIMA: tutup shift berjalan dulu, lalu buka baru.
//
// Tipe shift yang boleh dibuka dibatasi jendela jam owner (canOpenClient = saran di sisi
// layar; server tetap penentu akhir). Kalau pengaturan belum termuat → semua dikunci.
//
// Bagian-bagiannya (cari "BAGIAN ..."):
//   BAGIAN 1 — Ambil data (pengaturan jam + shift hari ini)
//   BAGIAN 2 — Ingatan layar (tipe shift + modal awal) + isi otomatis
//   BAGIAN 3 — Hitungan: tipe mana yang boleh dibuka + alasan dikunci
//   BAGIAN 4 — Simpan (buka kasir / serah-terima)
//   BAGIAN 5 — Kirim semua ke tampilan

import { useState, useEffect, useRef, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { shiftService, type OpenShiftPayload } from '@/services/shiftService'
import { settingsService } from '@/services/settingsService'
import { canOpenClient } from '@/lib/shiftWindow'
import type { Shift, ShiftType } from '@/types'
import { useToast } from '@/design-system/hooks/useToast'

export function useOpenShift(activeShifts: Shift[], onSuccess: () => void) {
  const toast = useToast()
  const queryClient = useQueryClient()

  // ============================================================
  // BAGIAN 1 — Ambil data: pengaturan jam shift + shift hari ini
  // ============================================================
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: settingsService.get,
    refetchOnMount: 'always',
  })
  const today = new Date().toISOString().slice(0, 10)
  const todayShiftsQuery = useQuery({
    queryKey: ['shifts', 'byDate', today],
    queryFn: () => shiftService.listShifts({ date: today }),
    refetchOnMount: 'always',
  })

  const settings = settingsQuery.data
  const hasOpenShift = activeShifts.length > 0
  const pagiOpenedToday = (todayShiftsQuery.data ?? []).some((shift) => shift.type === 'pagi')

  // Modal hari ini = modal shift TERAKHIR yang dibuka (bukan dijumlah). Dipakai untuk
  // mengisi otomatis: buka pertama → kosong; buka ulang/serah-terima → terisi angka
  // berjalan supaya kasir tinggal konfirmasi atau koreksi.
  const todayShifts = todayShiftsQuery.data ?? []
  const hasShiftToday = todayShifts.length > 0
  const todayModal = hasShiftToday
    ? [...todayShifts].sort((shiftA, shiftB) => shiftB.createdAt.localeCompare(shiftA.createdAt))[0]!.openingCash
    : 0

  // ============================================================
  // BAGIAN 2 — Ingatan layar: tipe shift + modal awal
  // ============================================================
  const [type, setType] = useState<ShiftType>('pagi')
  const [openingCash, setOpeningCash] = useState('')

  // ============================================================
  // BAGIAN 3 — Tipe mana yang boleh dibuka + alasan dikunci
  // ============================================================
  // Boleh dibuka untuk alur normal. Kalau pengaturan belum termuat → dikunci (false).
  function openable(shiftType: ShiftType): boolean {
    if (!settings) {
      return false
    }
    return canOpenClient({
      type: shiftType,
      settings,
      hasOpenShift,
      pagiOpenedToday,
    })
  }
  // Untuk serah-terima: shift berjalan akan ditutup dulu, jadi dievaluasi seakan belum
  // ada shift terbuka.
  function openableForHandover(shiftType: ShiftType): boolean {
    if (!settings) {
      return false
    }
    return canOpenClient({
      type: shiftType,
      settings,
      hasOpenShift: false,
      pagiOpenedToday,
    })
  }

  const anyOpenable = openable('pagi') || openable('malam')
  // Tipe yang bisa dipilih di layar: alur normal pakai openable, serah-terima pakai versi handover.
  const typeSelectable = (shiftType: ShiftType): boolean =>
    hasOpenShift ? openableForHandover(shiftType) : openable(shiftType)

  // Keterangan kecil di bawah tombol tipe yang sedang dikunci.
  const disabledReason = (shiftType: ShiftType): string | undefined => {
    if (typeSelectable(shiftType)) {
      return undefined
    }
    if (!settings) {
      return 'memuat…'
    }
    return 'di luar jam'
  }

  // Pilih otomatis tipe yang valid sesuai jendela jam (+ apakah ini alur serah-terima).
  useEffect(() => {
    if (!settings) return
    if (typeSelectable('pagi')) setType('pagi')
    else if (typeSelectable('malam')) setType('malam')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, hasOpenShift, pagiOpenedToday])

  // Isi otomatis modal dengan modal hari berjalan (sekali) saat buka ulang/serah-terima.
  const prefilledRef = useRef(false)
  useEffect(() => {
    if (prefilledRef.current) return
    if (hasShiftToday && openingCash === '') {
      setOpeningCash(String(todayModal))
      prefilledRef.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShiftToday, todayModal])

  const amount = Number(openingCash)
  const openingCashValid = openingCash !== '' && Number.isFinite(amount) && amount >= 0

  // ============================================================
  // BAGIAN 4 — Simpan ke server
  // ============================================================
  const openMutation = useMutation({
    mutationFn: (payload: OpenShiftPayload) => shiftService.openShift(payload),
    onSuccess: () => {
      toast.success('Shift berhasil dibuka')
      queryClient.invalidateQueries({ queryKey: ['shifts', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['cashierDashboard'] })
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal membuka shift'),
  })

  const handoverMutation = useMutation({
    mutationFn: async (payload: { type: ShiftType; openingCash: number }) => {
      const activeShift = activeShifts[0]
      if (activeShift) {
        await shiftService.closeShift(activeShift.id, 'handover')
      }
      return shiftService.openShift(payload)
    },
    onSuccess: () => {
      toast.success('Serah-terima berhasil')
      queryClient.invalidateQueries({ queryKey: ['shifts', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['cashierDashboard'] })
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal serah-terima shift'),
  })

  const isSubmitting = openMutation.isPending || handoverMutation.isPending

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!openingCashValid) {
      toast.error('Modal awal tidak valid')
      return
    }
    if (hasOpenShift) {
      if (!openableForHandover(type)) {
        toast.error('Tipe shift di luar jam untuk serah-terima')
        return
      }
      handoverMutation.mutate({ type, openingCash: amount })
      return
    }
    if (!openable(type)) {
      toast.error('Tipe shift di luar jam')
      return
    }
    openMutation.mutate({ type, openingCash: amount })
  }

  // Tombol simpan dikunci kalau: pengaturan belum termuat, sedang menyimpan, modal tidak
  // valid, tipe terpilih di luar jam, atau (alur normal) memang tak ada yang bisa dibuka.
  const submitDisabled = hasOpenShift
    ? !settings || !openableForHandover(type) || isSubmitting || !openingCashValid
    : !settings || !openable(type) || isSubmitting || !openingCashValid || !anyOpenable

  // ============================================================
  // BAGIAN 5 — Kirim semua ke tampilan
  // ============================================================
  return {
    settingsLoading: settingsQuery.isLoading,
    hasOpenShift,
    hasShiftToday,
    anyOpenable,
    type,
    setType,
    typeSelectable,
    disabledReason,
    openingCash,
    setOpeningCash,
    handleSubmit,
    submitDisabled,
    isSubmitting,
    // Pengaturan sudah termuat? (untuk teks "di luar jam operasional")
    settingsLoaded: !!settings,
  }
}
