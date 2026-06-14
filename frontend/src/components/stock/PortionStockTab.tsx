// PortionStockTab - tab pertama di StockPage.
// Display 25 portion stock dengan filter low + actions:
//   - Restock Pagi (batch, qty kelipatan 5)
//   - Barang Masuk (single item, darurat tengah hari)
//   - Opname (batch, input qty fisik)
//   - Mark Habis (quick set 0)

import { useState, useMemo, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, ClipboardCheck, XCircle, Truck, History, ArrowUpRight } from 'lucide-react'
import { portionService } from '@/services/portionService'
import { PORTION_REASON_LABEL, type PortionStockView, type StockType } from '@/types'
import { MenuTypeFilter, toggleStockType } from './MenuTypeFilter'
import { cn, formatDateTime } from '@/lib/utils'
import { relativeTime, isSameLocalDate } from '@/lib/relativeTime'
import {
  Button,
  IconButton,
  Badge,
  Skeleton,
  Dialog,
  Input,
  DataTable,
  PageContainer,
  type DataTableColumn,
} from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'
import { useStockListControls } from './useStockListControls'
import { StockFilterToolbar } from './StockFilterToolbar'
import { SortableHeader } from './SortableHeader'
import { StockHistorySheet, type HistoryMovement } from './StockHistorySheet'
import { useAuthStore } from '@/stores/authStore'

export default function PortionStockTab() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const isOwner = user?.role === 'owner'
  const [searchParams, setSearchParams] = useSearchParams()
  const [showRestockMorning, setShowRestockMorning] = useState(false)
  const [showOpname, setShowOpname] = useState(false)
  const [emergencyTarget, setEmergencyTarget] = useState<PortionStockView | null>(null)
  const [historyMenuId, setHistoryMenuId] = useState<number | null>(null)
  // REV 2.11 deep-link: ?focusMenuId=<id> → sorot + scroll baris stok.
  const [focusMenuId, setFocusMenuId] = useState<number | null>(() => {
    const rawFocusMenuId = searchParams.get('focusMenuId')
    return rawFocusMenuId ? Number(rawFocusMenuId) : null
  })
  // REV 2.8.1: filter tipe stok (multi-select). Default tampilkan yang tracked (portion).
  const [types, setTypes] = useState<Set<StockType>>(() => new Set<StockType>(['portion']))

  const { data: stocks = [], isLoading } = useQuery({
    queryKey: ['portionStocks'],
    queryFn: () => portionService.list(),
    // FIX (REV 2.8: filter pindah client-side, key tak lagi pakai filterLow):
    // stok porsi berkurang saat penjualan POS & balik saat void, tapi mutation itu
    // TIDAK invalidate ['portionStocks']. 'always' memaksa refetch tiap tab dibuka
    // supaya stok selalu current.
    refetchOnMount: 'always',
  })

  const markHabisMutation = useMutation({
    mutationFn: (menuId: number) => portionService.markHabis(menuId),
    onSuccess: () => {
      toast.success('Item ditandai habis')
      queryClient.invalidateQueries({ queryKey: ['portionStocks'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleMarkHabis = async (stock: PortionStockView) => {
    if (stock.currentQty === 0) {
      toast.info(`${stock.menuName} sudah 0`)
      return
    }
    const confirmed = await confirm({
      title: 'Tandai habis?',
      description: `${stock.menuName} akan di-set qty=0. Audit log akan tercatat.`,
      confirmText: 'Ya, Tandai Habis',
      tone: 'danger',
    })
    if (!confirmed) return
    markHabisMutation.mutate(stock.menuId)
  }

  const lowCount = useMemo(() => stocks.filter((stock) => stock.isLow).length, [stocks])

  const typeCounts = useMemo(() => {
    const counts: Record<StockType, number> = { portion: 0, linked: 0, nonStock: 0 }
    for (const stock of stocks) {
      counts[stock.stockType]++
    }
    return counts
  }, [stocks])

  const typeFiltered = useMemo(
    () => stocks.filter((stock) => types.has(stock.stockType)),
    [stocks, types]
  )

  const toggleType = (stockType: StockType) =>
    setTypes((previousTypes) => toggleStockType(previousTypes, stockType))

  // Modal restock/opname hanya untuk menu tracked (punya PortionStock).
  const portionStocks = useMemo(
    () => stocks.filter((stock) => stock.stockType === 'portion'),
    [stocks]
  )

  const controls = useStockListControls<PortionStockView>({
    rows: typeFiltered,
    getName: (stock) => stock.menuName,
    getCategoryValue: (stock) => stock.category,
    getCategoryLabel: (stock) => stock.category,
    getQty: (stock) => stock.currentQty ?? 0,
    getLastStockedAt: (stock) => stock.lastStockedAt,
    getStatus: (stock) =>
      stock.currentQty == null
        ? 'aman'
        : stock.currentQty <= 0
          ? 'habis'
          : stock.isLow
            ? 'rendah'
            : 'aman',
  })

  // REV 2.11 deep-link: ?action=opname → buka modal Opname sekali, lalu strip param.
  useEffect(() => {
    if (searchParams.get('action') === 'opname') {
      setShowOpname(true)
      setSearchParams(
        (previousParams) => {
          const nextParams = new URLSearchParams(previousParams)
          nextParams.delete('action')
          return nextParams
        },
        { replace: true }
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // REV 2.11 deep-link: ?focusMenuId → pastikan baris tampil (reset filter kalau perlu).
  const clearFocusParam = useCallback(() => {
    setSearchParams(
      (previousParams) => {
        const nextParams = new URLSearchParams(previousParams)
        nextParams.delete('focusMenuId')
        return nextParams
      },
      { replace: true }
    )
  }, [setSearchParams])

  useEffect(() => {
    if (focusMenuId == null) return
    if (controls.view.some((stock) => stock.menuId === focusMenuId)) return
    controls.resetFilters()
    setTypes(new Set<StockType>(['portion', 'linked', 'nonStock']))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMenuId])

  useEffect(() => {
    if (focusMenuId == null) return
    const element = document.getElementById('stock-row-' + focusMenuId)
    if (!element) return
    element.scrollIntoView({ block: 'center' })
    const timer = setTimeout(() => {
      setFocusMenuId(null)
      clearFocusParam()
    }, 2000)
    return () => clearTimeout(timer)
  }, [focusMenuId, controls.view, clearFocusParam])

  // Riwayat per item (drawer) - pakai endpoint detail yang membawa recentMovements.
  const { data: historyDetail, isLoading: historyLoading } = useQuery({
    queryKey: ['portionStock', historyMenuId],
    queryFn: () => portionService.detail(historyMenuId!),
    enabled: historyMenuId != null,
  })
  const historyMovements: HistoryMovement[] = (historyDetail?.recentMovements ?? []).map(
    (movement) => ({
      id: movement.id,
      reasonLabel: PORTION_REASON_LABEL[movement.reason],
      delta: movement.delta,
      qtyBefore: movement.qtyBefore,
      qtyAfter: movement.qtyAfter,
      note: movement.note,
      userName: movement.userName,
      createdAt: movement.createdAt,
      sourceLabel: movement.transactionId != null ? `Transaksi #${movement.transactionId}` : null,
    })
  )

  const columns: DataTableColumn<PortionStockView>[] = [
    {
      key: 'menu',
      header: (
        <SortableHeader
          label="Menu"
          active={controls.sortKey === 'name'}
          dir={controls.sortDir}
          onSort={() => controls.setSort('name')}
        />
      ),
      cell: (stock) => (
        <div>
          <div className="font-medium text-neutral-900">{stock.menuName}</div>
          <div className="flex items-center gap-1.5">
            <span className="text-caption text-neutral-500">{stock.category}</span>
            {stock.stockType !== 'portion' && (
              <Badge tone="neutral" size="sm">
                {stock.stockType === 'linked' ? 'Ikut menu lain' : 'Tidak di-track'}
              </Badge>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'qty',
      header: (
        <SortableHeader
          label="Qty"
          align="right"
          active={controls.sortKey === 'qty'}
          dir={controls.sortDir}
          onSort={() => controls.setSort('qty')}
        />
      ),
      align: 'right',
      cell: (stock) =>
        stock.currentQty == null ? (
          <span className="text-neutral-300">-</span>
        ) : (
          <span
            className={cn(
              'font-semibold tabular-nums',
              stock.currentQty <= 0
                ? 'text-danger-700'
                : stock.isLow
                  ? 'text-warning-700'
                  : 'text-neutral-900'
            )}
          >
            {stock.currentQty}
          </span>
        ),
    },
    {
      key: 'min',
      header: 'Min',
      align: 'right',
      cell: (stock) => (
        <span className="text-neutral-500 tabular-nums">{stock.minStock ?? '-'}</span>
      ),
    },
    {
      key: 'lastStocked',
      header: (
        <SortableHeader
          label="Terakhir di-stok"
          align="right"
          active={controls.sortKey === 'lastStocked'}
          dir={controls.sortDir}
          onSort={() => controls.setSort('lastStocked')}
        />
      ),
      align: 'right',
      hideMobile: true,
      cell: (stock) =>
        stock.stockType !== 'portion' ? (
          <span className="text-neutral-300">-</span>
        ) : stock.lastStockedAt ? (
          <div>
            <div className="text-neutral-700">{relativeTime(stock.lastStockedAt)}</div>
            <div className="text-caption text-neutral-400">{formatDateTime(stock.lastStockedAt)}</div>
          </div>
        ) : (
          <span className="text-neutral-400">belum pernah</span>
        ),
    },
    {
      key: 'suggested',
      header: 'Saran',
      align: 'right',
      hideMobile: true,
      cell: (stock) =>
        stock.suggestedRestockMorning > 0 ? (
          <Badge tone="warning" size="sm">+{stock.suggestedRestockMorning}</Badge>
        ) : (
          <span className="text-neutral-400">-</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (stock) => (
        <div className="inline-flex items-center gap-1">
          {/* Aksi stok hanya untuk menu tracked (portion). Non-portion tak punya stok/movement. */}
          {stock.stockType === 'portion' && (
            <>
              <IconButton
                label={`Barang masuk ${stock.menuName}`}
                icon={<Truck />}
                variant="ghost"
                size="sm"
                onClick={() => setEmergencyTarget(stock)}
                className="text-success-700 hover:bg-success-50"
              />
              <IconButton
                label={`Riwayat ${stock.menuName}`}
                icon={<History />}
                variant="ghost"
                size="sm"
                onClick={() => setHistoryMenuId(stock.menuId)}
                className="text-neutral-600 hover:bg-neutral-100"
              />
              <IconButton
                label={`Tandai ${stock.menuName} habis`}
                icon={<XCircle />}
                variant="ghost"
                size="sm"
                onClick={() => handleMarkHabis(stock)}
                disabled={markHabisMutation.isPending}
                className="text-warning-700 hover:bg-warning-50"
              />
            </>
          )}
          {/* REV 2.11: lompat ke Katalog Menu (owner-only; Menu owner-only route). */}
          {isOwner && (
            <IconButton
              label={`Buka ${stock.menuName} di Menu`}
              icon={<ArrowUpRight />}
              variant="ghost"
              size="sm"
              onClick={() => navigate('/menu?focusMenuId=' + stock.menuId)}
              className="text-primary-700 hover:bg-primary-50"
            />
          )}
        </div>
      ),
    },
  ]

  return (
    <PageContainer>
      <StockFilterToolbar
        controls={controls}
        searchPlaceholder="Cari menu…"
        extraFilters={<MenuTypeFilter selected={types} counts={typeCounts} onToggle={toggleType} />}
        rightBadge={
          lowCount > 0 ? (
            <Badge tone="warning" size="sm">
              {lowCount} rendah
            </Badge>
          ) : undefined
        }
      >
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={() => setShowRestockMorning(true)}
        >
          Restock Pagi
        </Button>
        <Button
          variant="outline"
          size="md"
          leftIcon={<ClipboardCheck className="w-4 h-4" />}
          onClick={() => setShowOpname(true)}
        >
          Opname
        </Button>
      </StockFilterToolbar>

      {/* List */}
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <DataTable
          columns={columns}
          data={controls.view}
          rowKey={(stock) => stock.menuId}
          rowId={(stock) => 'stock-row-' + stock.menuId}
          rowClassName={(stock) =>
            stock.menuId === focusMenuId ? 'ring-2 ring-primary-400 ring-inset' : undefined
          }
          emptyTitle="Tidak ada item"
          emptyDescription={
            controls.activeFilterCount > 0
              ? 'Tidak ada item cocok dengan filter.'
              : 'Stok porsi belum ada.'
          }
          mobileCard={(stock) => {
            const tracked = stock.stockType === 'portion'
            return (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-neutral-900">{stock.menuName}</p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-caption text-neutral-500">{stock.category}</span>
                      {!tracked && (
                        <Badge tone="neutral" size="sm">
                          {stock.stockType === 'linked' ? 'Ikut menu lain' : 'Tidak di-track'}
                        </Badge>
                      )}
                    </div>
                    {tracked && (
                      <p className="text-caption text-neutral-400">
                        {stock.lastStockedAt ? relativeTime(stock.lastStockedAt) : 'belum pernah di-stok'}
                        {isSameLocalDate(stock.lastStockedAt) && ' · dicek hari ini'}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    {tracked ? (
                      <>
                        <p
                          className={cn(
                            'text-title font-semibold tabular-nums',
                            stock.currentQty != null && stock.currentQty <= 0
                              ? 'text-danger-700'
                              : stock.isLow
                                ? 'text-warning-700'
                                : 'text-neutral-900'
                          )}
                        >
                          {stock.currentQty}
                        </p>
                        <p className="text-caption text-neutral-500">min {stock.minStock}</p>
                      </>
                    ) : (
                      <p className="text-title font-semibold text-neutral-300">-</p>
                    )}
                  </div>
                </div>
                {tracked && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-neutral-100">
                    {stock.suggestedRestockMorning > 0 ? (
                      <Badge tone="warning" size="sm">Saran +{stock.suggestedRestockMorning}</Badge>
                    ) : (
                      <Badge tone="success" size="sm">Aman</Badge>
                    )}
                    <div className="inline-flex items-center gap-1">
                      <IconButton
                        label={`Riwayat ${stock.menuName}`}
                        icon={<History />}
                        variant="ghost"
                        size="sm"
                        onClick={() => setHistoryMenuId(stock.menuId)}
                        className="text-neutral-600"
                      />
                      <IconButton
                        label={`Barang masuk ${stock.menuName}`}
                        icon={<Truck />}
                        variant="ghost"
                        size="sm"
                        onClick={() => setEmergencyTarget(stock)}
                        className="text-success-700"
                      />
                      <IconButton
                        label={`Tandai ${stock.menuName} habis`}
                        icon={<XCircle />}
                        variant="ghost"
                        size="sm"
                        onClick={() => handleMarkHabis(stock)}
                        className="text-warning-700"
                      />
                      {isOwner && (
                        <IconButton
                          label={`Buka ${stock.menuName} di Menu`}
                          icon={<ArrowUpRight />}
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate('/menu?focusMenuId=' + stock.menuId)}
                          className="text-primary-700"
                        />
                      )}
                    </div>
                  </div>
                )}
                {!tracked && isOwner && (
                  <div className="flex items-center justify-end pt-1.5 border-t border-neutral-100">
                    <IconButton
                      label={`Buka ${stock.menuName} di Menu`}
                      icon={<ArrowUpRight />}
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/menu?focusMenuId=' + stock.menuId)}
                      className="text-primary-700"
                    />
                  </div>
                )}
              </div>
            )
          }}
        />
      )}

      {showRestockMorning && (
        <RestockMorningModal
          stocks={portionStocks}
          onClose={() => setShowRestockMorning(false)}
          onSuccess={() => {
            setShowRestockMorning(false)
            queryClient.invalidateQueries({ queryKey: ['portionStocks'] })
          }}
        />
      )}

      {showOpname && (
        <OpnameModal
          stocks={portionStocks}
          onClose={() => setShowOpname(false)}
          onSuccess={() => {
            setShowOpname(false)
            queryClient.invalidateQueries({ queryKey: ['portionStocks'] })
          }}
        />
      )}

      {emergencyTarget && (
        <EmergencyInModal
          stock={emergencyTarget}
          onClose={() => setEmergencyTarget(null)}
          onSuccess={() => {
            setEmergencyTarget(null)
            queryClient.invalidateQueries({ queryKey: ['portionStocks'] })
          }}
        />
      )}

      <StockHistorySheet
        open={historyMenuId != null}
        onOpenChange={(isOpen) => !isOpen && setHistoryMenuId(null)}
        title={historyDetail?.menuName ?? 'Riwayat stok'}
        subtitle={
          historyDetail
            ? `Stok ${historyDetail.currentQty ?? '-'} · min ${historyDetail.minStock ?? '-'}`
            : undefined
        }
        isLoading={historyLoading}
        movements={historyMovements}
        unitSuffix="porsi"
      />
    </PageContainer>
  )
}

// ============================================================
// Modals
// ============================================================

function RestockMorningModal({
  stocks,
  onClose,
  onSuccess,
}: {
  stocks: PortionStockView[]
  onClose: () => void
  onSuccess: () => void
}) {
  const toast = useToast()
  const [qtyByMenu, setQtyByMenu] = useState<Record<number, number>>(() => {
    const initialQty: Record<number, number> = {}
    for (const stock of stocks) {
      if (stock.suggestedRestockMorning > 0) {
        initialQty[stock.menuId] = stock.suggestedRestockMorning
      }
    }
    return initialQty
  })

  const restock = useMutation({
    mutationFn: portionService.restockMorning,
    onSuccess: () => {
      toast.success('Restock pagi berhasil')
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleSubmit = () => {
    const items = Object.entries(qtyByMenu)
      .filter(([, qty]) => qty > 0)
      .map(([menuId, qty]) => ({ menuId: Number(menuId), qty }))
    if (items.length === 0) {
      toast.error('Isi minimal 1 item dengan qty > 0')
      return
    }
    for (const item of items) {
      if (item.qty % 5 !== 0) {
        const name = stocks.find((stock) => stock.menuId === item.menuId)?.menuName ?? `Item #${item.menuId}`
        toast.error(`Qty restock pagi harus kelipatan 5 (${name})`)
        return
      }
    }
    restock.mutate({ items })
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Restock Pagi"
      description="Qty harus kelipatan 5. Pre-fill mengikuti saran sistem untuk item yang rendah."
      size="lg"
      footer={
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={handleSubmit}
          loading={restock.isPending}
        >
          Simpan Restock
        </Button>
      }
    >
      <div className="space-y-2">
        {stocks.map((stock) => (
          <div
            key={stock.menuId}
            className="flex items-center gap-3 py-2 border-b border-neutral-100 last:border-0"
          >
            <span className="flex-1 truncate text-body-sm text-neutral-800">{stock.menuName}</span>
            <span className="text-caption text-neutral-500 w-16 text-right tabular-nums">
              {stock.currentQty}/{stock.minStock}
            </span>
            <Input
              label={`Qty restock ${stock.menuName}`}
              hideLabel
              type="number"
              inputMode="numeric"
              min={0}
              step={5}
              value={qtyByMenu[stock.menuId] ?? ''}
              onChange={(event) =>
                setQtyByMenu((previousQty) => ({
                  ...previousQty,
                  [stock.menuId]: Number(event.target.value) || 0,
                }))
              }
              placeholder="0"
              containerClassName="w-24"
              className="text-right tabular-nums"
            />
          </div>
        ))}
      </div>
    </Dialog>
  )
}

function OpnameModal({
  stocks,
  onClose,
  onSuccess,
}: {
  stocks: PortionStockView[]
  onClose: () => void
  onSuccess: () => void
}) {
  const toast = useToast()
  const [qtyFisikByMenu, setQtyFisikByMenu] = useState<Record<number, number | ''>>({})

  const opname = useMutation({
    mutationFn: portionService.opname,
    onSuccess: () => {
      toast.success('Opname berhasil')
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleSubmit = () => {
    const items = Object.entries(qtyFisikByMenu)
      .filter(([, qty]) => qty !== '' && qty !== undefined && Number(qty) >= 0)
      .map(([menuId, qty]) => ({ menuId: Number(menuId), qtyFisik: Number(qty) }))
    if (items.length === 0) {
      toast.error('Isi minimal 1 item qty fisik')
      return
    }
    opname.mutate({ items, note: 'Opname' })
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Opname Stok Porsi"
      description="Isi qty fisik aktual untuk item yang dicek. Sistem akan hitung selisih + audit log."
      size="lg"
      footer={
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={handleSubmit}
          loading={opname.isPending}
        >
          Konfirmasi Opname
        </Button>
      }
    >
      <div className="space-y-2">
        {stocks.map((stock) => (
          <div
            key={stock.menuId}
            className="flex items-center gap-3 py-2 border-b border-neutral-100 last:border-0"
          >
            <span className="flex-1 truncate text-body-sm text-neutral-800">{stock.menuName}</span>
            <span className="text-caption text-neutral-500 w-16 text-right tabular-nums">
              sistem {stock.currentQty}
            </span>
            <Input
              label={`Qty fisik ${stock.menuName}`}
              hideLabel
              type="number"
              inputMode="numeric"
              min={0}
              value={qtyFisikByMenu[stock.menuId] ?? ''}
              onChange={(event) =>
                setQtyFisikByMenu((previousQty) => ({
                  ...previousQty,
                  [stock.menuId]: event.target.value === '' ? '' : Number(event.target.value),
                }))
              }
              placeholder="-"
              containerClassName="w-24"
              className="text-right tabular-nums"
            />
          </div>
        ))}
      </div>
    </Dialog>
  )
}

function EmergencyInModal({
  stock,
  onClose,
  onSuccess,
}: {
  stock: PortionStockView
  onClose: () => void
  onSuccess: () => void
}) {
  const toast = useToast()
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')

  const emergencyIn = useMutation({
    mutationFn: portionService.emergencyIn,
    onSuccess: () => {
      toast.success(`Barang masuk ${stock.menuName}`)
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleSubmit = () => {
    const qtyNumber = Number(qty)
    if (!Number.isInteger(qtyNumber) || qtyNumber < 1) {
      toast.error('Qty harus integer ≥ 1')
      return
    }
    emergencyIn.mutate({ menuId: stock.menuId, qty: qtyNumber, note: note || undefined })
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={`Barang Masuk: ${stock.menuName}`}
      description="Restock darurat tengah hari."
      size="sm"
      footer={
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={handleSubmit}
          loading={emergencyIn.isPending}
        >
          Simpan
        </Button>
      }
    >
      <div className="space-y-3">
        <Input
          label="Qty datang"
          type="number"
          inputMode="numeric"
          min={1}
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          placeholder="5"
          autoFocus
          required
        />
        <Input
          label="Catatan (opsional)"
          type="text"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Mis. Antar via Gojek 18:30"
        />
      </div>
    </Dialog>
  )
}
