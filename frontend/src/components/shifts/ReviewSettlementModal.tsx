// Modal "Review Setoran" untuk owner. Dibuka dari tombol Review di halaman Tutup Kasir.
// Bedanya dengan tombol cepat: rincian uang ditampilkan dulu (SettlementDetail) supaya
// owner bisa memeriksa angka sebelum menandai "sudah direview".

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle } from 'lucide-react'
import { settlementService } from '@/services/settlementService'
import type { Settlement } from '@/types'
import { formatDate } from '@/lib/utils'
import { Dialog, Button, Badge } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import SettlementDetail from '@/components/shifts/SettlementDetail'

export default function ReviewSettlementModal({
  settlement,
  onClose,
}: {
  // null = modal tertutup. Setoran yang sedang ditinjau saat tidak null.
  settlement: Settlement | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const reviewMutation = useMutation({
    mutationFn: (id: number) => settlementService.review(id),
    onSuccess: () => {
      toast.success('Setoran ditandai sudah direview')
      queryClient.invalidateQueries({ queryKey: ['settlements'] })
      queryClient.invalidateQueries({ queryKey: ['settlement'] })
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Dialog
      open={settlement !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
      title="Review Setoran"
      description="Periksa rincian uang dulu sebelum menandai sudah direview."
      size="lg"
      footer={
        settlement && (
          <>
            <Button variant="outline" size="md" onClick={onClose}>
              Batal
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => reviewMutation.mutate(settlement.id)}
              loading={reviewMutation.isPending}
            >
              Tandai Sudah Direview
            </Button>
          </>
        )
      }
    >
      {settlement && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-warning-600" />
            <div className="min-w-0 flex-1">
              <h2 className="text-title font-semibold text-neutral-900">
                Setoran {formatDate(settlement.date)}
              </h2>
              <p className="text-caption text-neutral-500">{settlement.cashierName}</p>
            </div>
            <Badge tone="warning" size="md">
              Disetor
            </Badge>
          </div>

          <SettlementDetail settlement={settlement} />
        </div>
      )}
    </Dialog>
  )
}
