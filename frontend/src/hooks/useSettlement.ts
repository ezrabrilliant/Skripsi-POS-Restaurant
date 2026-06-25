// Controller untuk halaman Tutup Kasir (Settlement) - bagian level atas: "pilih shift
// yang perlu disetor" + "tutup shift". Pola sama usePaymentFlow: halaman cukup memanggil
// useSettlement() lalu menampilkan. Info shift aktif diambil dari connector useShift
// (tidak query getActiveShifts sendiri).

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AxiosError } from 'axios'
import { shiftService } from '@/services/shiftService'
import { useShift } from '@/hooks/useShift'
import { pickShiftToSettle } from '@/lib/shift'
import { useAuthStore } from '@/stores/authStore'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'
import type { OpenOrdersGroup } from '@/components/shifts/CloseShiftBlockedModal'

export function useSettlement() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()

  const isOwner = user?.role === 'owner'

  // Shift yang masih terbuka (dari connector tunggal useShift) - kunci cache sama dengan
  // gate POS & Beranda, jadi tidak mungkin kontradiksi.
  const { activeShifts, isLoading: activeLoading } = useShift()

  // Cadangan kalau tak ada shift terbuka: untuk menyetor hari yang sudah ditutup tapi
  // belum disetor. Owner lihat shift terakhir se-sistem; kasir lihat shift miliknya.
  const { data: recentShifts = [], isLoading: recentLoading } = useQuery({
    queryKey: ['shifts', 'recent', isOwner ? 'system' : user?.id],
    queryFn: () => shiftService.listShifts(isOwner ? {} : { cashierId: user?.id }),
    enabled: !!user,
  })

  const shiftsLoading = activeLoading || recentLoading
  // Shift mana yang perlu diproses (utamakan yang masih terbuka). Lihat lib/shift.ts.
  const targetShift = pickShiftToSettle(activeShifts, recentShifts)

  // Kalau saat tutup shift ternyata masih ada pesanan terbuka, server menolak (409) dan
  // mengirim daftar pesanannya -> tampung di sini untuk ditampilkan di modal.
  const [blockedGroups, setBlockedGroups] = useState<OpenOrdersGroup[] | null>(null)

  const closeShiftMutation = useMutation({
    mutationFn: (id: number) => shiftService.closeShift(id, 'final'),
    onSuccess: () => {
      toast.success('Shift ditutup')
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
    },
    onError: (error: AxiosError<{ data?: { openOrders?: OpenOrdersGroup[] } }>) => {
      const groups = error.response?.data?.data?.openOrders
      if (error.response?.status === 409 && groups?.length) {
        setBlockedGroups(groups)
      } else {
        toast.error((error as Error).message)
      }
    },
  })

  // Tombol "Tutup Shift": tanya dulu, lalu tutup shift yang jadi target.
  const handleCloseShift = async () => {
    if (!targetShift) return
    const confirmed = await confirm({
      title: `Tutup shift ${targetShift.type ?? ''}${
        targetShift.cashierName ? ` milik ${targetShift.cashierName}` : ''
      }?`,
      description: 'Setelah ditutup tidak bisa terima transaksi baru. Lanjut ke settlement.',
      confirmText: 'Ya, Tutup',
      tone: 'danger',
    })
    if (!confirmed) return
    closeShiftMutation.mutate(targetShift.id)
  }

  return {
    isOwner,
    shiftsLoading,
    targetShift,
    handleCloseShift,
    isClosingShift: closeShiftMutation.isPending,
    blockedGroups,
    setBlockedGroups,
  }
}
