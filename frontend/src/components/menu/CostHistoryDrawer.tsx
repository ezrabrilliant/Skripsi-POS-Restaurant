// CostHistoryDrawer - drawer riwayat perubahan modal/COGS per menu (REV 2.11).
// Diekstrak supaya dipakai bareng MenuJualTab + VarianSkuTab (tab Katalog Menu).
// Memetakan MenuCostMovementView ke HistoryMovement (shape generic StockHistorySheet):
// costBefore→qtyBefore, costAfter→qtyAfter, delta = after − before, unit "Rp".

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
