// "Otak" daftar tunggu meja. Mengambil daftar antrian aktif + menyediakan aksi
// (tambah / dudukkan / batal) beserta penyegaran cache. View (WaitingListPanel) tinggal
// memanggil + menampilkan.
//
// Daftar di-refresh berkala (auto-refresh ~30 detik), sama seperti data shift & meja,
// supaya antrian yang dicatat satu perangkat ikut terlihat di perangkat lain.

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { waitingService, type CreateWaitingPayload } from '@/services/waitingService'
import { queryKeys } from '@/lib/queryKeys'
import { useToast } from '@/design-system/hooks/useToast'

export function useWaitingList() {
  const queryClient = useQueryClient()
  const toast = useToast()

  const { data: entries = [], isLoading } = useQuery({
    queryKey: queryKeys.waitingList,
    queryFn: () => waitingService.list(),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.waitingList })

  const addMutation = useMutation({
    mutationFn: (payload: CreateWaitingPayload) => waitingService.add(payload),
    onSuccess: () => {
      toast.success('Antrian ditambahkan')
      refresh()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const seatMutation = useMutation({
    mutationFn: ({ id, tableNumber }: { id: number; tableNumber: number }) =>
      waitingService.seat(id, tableNumber),
    // Tanpa toast: setelah dipanggil, layar langsung membuka input pesanan meja itu.
    onSuccess: () => refresh(),
    onError: (error: Error) => toast.error(error.message),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => waitingService.cancel(id),
    onSuccess: () => {
      toast.success('Antrian dibatalkan')
      refresh()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return {
    entries,
    isLoading,
    add: (payload: CreateWaitingPayload) => addMutation.mutateAsync(payload),
    addPending: addMutation.isPending,
    seat: (id: number, tableNumber: number) => seatMutation.mutateAsync({ id, tableNumber }),
    seatPending: seatMutation.isPending,
    cancel: (id: number) => cancelMutation.mutate(id),
    cancelPending: cancelMutation.isPending,
  }
}
