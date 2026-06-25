// Controller untuk Modal Serah Terima (take over shift kasir lain).
//
// Mengumpulkan: (1) ringkasan kondisi shift yang diserahkan - pesanan yang masih
// berjalan + uang yang sudah dibayar hari ini, dan (2) aksi serah terima itu sendiri -
// tutup shift lama (mode handover) lalu buka shift baru atas nama kasir yang take over.
//
// Hitungan ringkasan murni ada di lib/shift.ts (summarizeHandover); jam buka shift baru
// divalidasi pakai lib/shiftWindow (canOpenClient) - sama seperti Buka Kasir biasa.

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { shiftService, type OpenShiftPayload } from '@/services/shiftService'
import { settingsService } from '@/services/settingsService'
import { transactionService } from '@/services/transactionService'
import { canOpenClient } from '@/lib/shiftWindow'
import { summarizeHandover } from '@/lib/shift'
import { queryKeys } from '@/lib/queryKeys'
import { useToast } from '@/design-system/hooks/useToast'
import type { Shift, ShiftType } from '@/types'

export function useShiftHandover(outgoingShift: Shift, onDone: () => void) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const today = new Date().toISOString().slice(0, 10)

  // Pesanan masih berjalan (pakai cache "open hari ini" yang sama dengan POS) + transaksi
  // yang sudah dibayar hari ini. Selalu disegarkan saat modal dibuka biar tidak basi.
  const { data: openDineIn = [], isLoading: loadingOngoing } = useQuery({
    queryKey: queryKeys.transactions.openToday,
    queryFn: () => transactionService.list({ status: 'open', orderType: 'dineIn', date: today }),
    refetchOnMount: 'always',
  })
  const { data: paidToday = [], isLoading: loadingPaid } = useQuery({
    queryKey: queryKeys.transactions.paidToday(today),
    queryFn: () => transactionService.list({ status: 'paid', date: today }),
    refetchOnMount: 'always',
  })
  const summary = summarizeHandover(openDineIn, paidToday)
  const isLoadingSummary = loadingOngoing || loadingPaid

  // Untuk memvalidasi jam buka shift baru (advisory; server tetap penentu akhir).
  const settingsQuery = useQuery({ queryKey: queryKeys.appSettings, queryFn: settingsService.get })
  const todayShiftsQuery = useQuery({
    queryKey: ['shifts', 'byDate', today],
    queryFn: () => shiftService.listShifts({ date: today }),
  })
  const settings = settingsQuery.data
  const pagiOpenedToday = (todayShiftsQuery.data ?? []).some((shift) => shift.type === 'pagi')
  // Saat serah terima, shift lama ditutup dulu -> nilai seakan belum ada shift terbuka.
  const isTypeSelectable = (shiftType: ShiftType): boolean =>
    !!settings && canOpenClient({ type: shiftType, settings, hasOpenShift: false, pagiOpenedToday })

  const [type, setType] = useState<ShiftType>('malam')
  const [openingCash, setOpeningCash] = useState('')

  // Begitu pengaturan termuat, pilih otomatis tipe shift yang memang boleh dibuka sekarang.
  useEffect(() => {
    if (!settings) return
    if (isTypeSelectable('malam')) setType('malam')
    else if (isTypeSelectable('pagi')) setType('pagi')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, pagiOpenedToday])

  const openingCashAmount = Number(openingCash)
  const openingCashValid =
    openingCash !== '' && Number.isFinite(openingCashAmount) && openingCashAmount >= 0

  const handoverMutation = useMutation({
    mutationFn: async (payload: OpenShiftPayload) => {
      await shiftService.closeShift(outgoingShift.id, 'handover')
      return shiftService.openShift(payload)
    },
    onSuccess: () => {
      toast.success('Serah terima berhasil')
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
      onDone()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal serah terima'),
  })

  const submitDisabled =
    handoverMutation.isPending || !settings || !isTypeSelectable(type) || !openingCashValid

  const handleSubmit = () => {
    if (submitDisabled) return
    handoverMutation.mutate({
      type,
      openingCash: openingCashAmount,
    })
  }

  return {
    summary,
    isLoadingSummary,
    type,
    setType,
    isTypeSelectable,
    openingCash,
    setOpeningCash,
    submitDisabled,
    isSubmitting: handoverMutation.isPending,
    handleSubmit,
  }
}
