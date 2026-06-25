// Panel geser berisi riwayat perubahan harga modal sebuah menu. Memakai ulang panel
// riwayat yang sama dengan stok, jadi datanya disesuaikan dulu ke bentuk yang sama.

import { useQuery } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { COST_REASON_LABEL } from '@/types'
import { StockHistorySheet, type HistoryMovement } from '@/components/stock/StockHistorySheet'

export function CostHistoryDrawer({ menuId, onClose }: { menuId: number; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['menuCostHistory', menuId],
    queryFn: () => menuService.costHistory(menuId),
  })
  const movements: HistoryMovement[] = (data ?? []).map((movement) => ({
    id: movement.id,
    reasonLabel: COST_REASON_LABEL[movement.reason],
    delta: (movement.costAfter ?? 0) - (movement.costBefore ?? 0),
    qtyBefore: movement.costBefore,
    qtyAfter: movement.costAfter,
    note: movement.note,
    userName: movement.userName,
    createdAt: movement.createdAt,
    sourceLabel: null,
  }))
  return (
    <StockHistorySheet
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Riwayat Modal"
      isLoading={isLoading}
      movements={movements}
      unitSuffix="Rp"
    />
  )
}
