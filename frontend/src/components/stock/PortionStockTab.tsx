// PortionStockTab - tab utama di halaman Stok (PAGE /stocks). Ini VIEW saja: menampilkan daftar stok
// + tombol aksi + modal. Semua urusan data (ambil stok, riwayat, dan aksi restock/
// opname/barang-masuk/tandai-habis) ditangani hook features/stock/useStockData; hitungan
// & validasi ada di lib/stockOpname. Komponen ini fokus pada tampilan.
//
// Aksi yang tersedia:
//   - Restock Pagi (batch, qty bebas — saran kelipatan 5 lewat pre-fill)
//   - Barang Masuk (1 item, restock darurat tengah hari)
//   - Opname (batch, input qty fisik)
//   - Tandai Habis (set 0 cepat)

import { useState, useMemo, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, ClipboardCheck, XCircle, Truck, History, ArrowUpRight, UtensilsCrossed } from 'lucide-react'
import type { PortionStockView, StockType } from '@/types'
import type {
  RestockMorningPayload,
  EmergencyInPayload,
  OpnamePayload,
} from '@/services/portionService'
import { MenuTypeFilter, toggleStockType } from './MenuTypeFilter'
import { cn, formatDateTime } from '@/lib/utils'
import { relativeTime, isSameLocalDate } from '@/lib/relativeTime'
import { stockLevelStatus, filterByStockTypes, validateRestockItems, validateOpnameItems, validateEmergencyQty } from '@/lib/stockOpname'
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
import { StockHistorySheet } from './StockHistorySheet'
import { useAuthStore } from '@/stores/authStore'
import { useStockData } from '@/features/stock/useStockData'

// Thumbnail foto menu untuk daftar stok. Pola sama dengan halaman Menu (MenuJualTab):
// foto di-crop object-cover, fallback ikon garpu kalau menu belum berfoto.
function MenuThumb({ imageUrl }: { imageUrl: string | null }) {
  return (
    <div className="h-10 w-10 shrink-0 rounded-lg overflow-hidden bg-neutral-100">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-neutral-300">
          <UtensilsCrossed className="h-5 w-5" />
        </div>
      )}
    </div>
  )
}

export default function PortionStockTab() {
  const confirm = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const isOwner = user?.role === 'owner'
  const [searchParams, setSearchParams] = useSearchParams()

  // Semua data + aksi stok berasal dari satu hook.
  const stock = useStockData()

  const [showRestockMorning, setShowRestockMorning] = useState(false)
  const [showOpname, setShowOpname] = useState(false)
  const [emergencyTarget, setEmergencyTarget] = useState<PortionStockView | null>(null)
  // Tautan langsung: ?focusMenuId=<id> → sorot + gulir ke baris stok itu.
  const [focusMenuId, setFocusMenuId] = useState<number | null>(() => {
    const rawFocusMenuId = searchParams.get('focusMenuId')
    return rawFocusMenuId ? Number(rawFocusMenuId) : null
  })
  // Filter jenis stok (boleh pilih beberapa). Bawaannya tampilkan yang dilacak (porsi).
  const [types, setTypes] = useState<Set<StockType>>(() => new Set<StockType>(['portion']))

  const handleMarkHabis = async (item: PortionStockView) => {
    if (item.currentQty === 0) {
      toast.info(`${item.menuName} sudah 0`)
      return
    }
    const confirmed = await confirm({
      title: 'Tandai habis?',
      description: `Tandai Menu ${item.menuName} sebagai habis. Audit log akan tercatat.`,
      confirmText: 'Ya, Tandai Habis',
      tone: 'danger',
    })
    if (!confirmed) return
    stock.markHabis(item.menuId)
  }

  // Daftar setelah disaring tipe stok yang dipilih (porsi / ikut-menu-lain / tak-dilacak).
  const typeFiltered = useMemo(
    () => filterByStockTypes(stock.stocks, types),
    [stock.stocks, types],
  )

  const toggleType = (stockType: StockType) =>
    setTypes((previousTypes) => toggleStockType(previousTypes, stockType))

  const controls = useStockListControls<PortionStockView>({
    rows: typeFiltered,
    getName: (item) => item.menuName,
    getCategoryValue: (item) => item.category,
    getCategoryLabel: (item) => item.category,
    getQty: (item) => item.currentQty ?? 0,
    getLastStockedAt: (item) => item.lastStockedAt,
    getStatus: (item) => stockLevelStatus(item),
  })

  // Tautan langsung: ?action=opname → buka jendela Opname sekali, lalu bersihkan parameter.
  useEffect(() => {
    if (searchParams.get('action') === 'opname') {
      setShowOpname(true)
      setSearchParams(
        (previousParams) => {
          const nextParams = new URLSearchParams(previousParams)
          nextParams.delete('action')
          return nextParams
        },
        { replace: true },
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Tautan langsung: ?focusMenuId → pastikan baris terlihat (reset filter kalau perlu).
  const clearFocusParam = useCallback(() => {
    setSearchParams(
      (previousParams) => {
        const nextParams = new URLSearchParams(previousParams)
        nextParams.delete('focusMenuId')
        return nextParams
      },
      { replace: true },
    )
  }, [setSearchParams])

  useEffect(() => {
    if (focusMenuId == null) return
    if (controls.view.some((item) => item.menuId === focusMenuId)) return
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
      cell: (item) => (
        <div className="flex items-center gap-3">
          <MenuThumb imageUrl={item.imageUrl} />
          <div>
            <div className="font-medium text-neutral-900">{item.menuName}</div>
            <div className="flex items-center gap-1.5">
              <span className="text-caption text-neutral-500">{item.category}</span>
              {item.stockType !== 'portion' && (
                <Badge tone="neutral" size="sm">
                  {item.stockType === 'linked' ? 'Ikut menu lain' : 'Tidak di-track'}
                </Badge>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'qty',
      header: (
        <SortableHeader
          label="Quantity"
          align="right"
          active={controls.sortKey === 'qty'}
          dir={controls.sortDir}
          onSort={() => controls.setSort('qty')}
        />
      ),
      align: 'right',
      cell: (item) =>
        item.currentQty == null ? (
          <span className="text-neutral-300">-</span>
        ) : (
          <span
            className={cn(
              'font-semibold tabular-nums',
              item.currentQty <= 0
                ? 'text-danger-700'
                : item.isLow
                  ? 'text-warning-700'
                  : 'text-neutral-900',
            )}
          >
            {item.currentQty}
          </span>
        ),
    },
    {
      key: 'min',
      header: 'Min',
      align: 'right',
      cell: (item) => (
        <span className="text-neutral-500 tabular-nums">{item.minStock ?? '-'}</span>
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
      cell: (item) =>
        item.stockType !== 'portion' ? (
          <span className="text-neutral-300">-</span>
        ) : item.lastStockedAt ? (
          <div>
            <div className="text-neutral-700">{relativeTime(item.lastStockedAt)}</div>
            <div className="text-caption text-neutral-400">{formatDateTime(item.lastStockedAt)}</div>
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
      cell: (item) =>
        item.suggestedRestockMorning > 0 ? (
          <Badge tone="warning" size="sm">+{item.suggestedRestockMorning}</Badge>
        ) : (
          <span className="text-neutral-400">-</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (item) => (
        <div className="inline-flex items-center gap-1">
          {/* Aksi stok hanya untuk menu tracked (portion). Non-portion tak punya stok/movement. */}
          {item.stockType === 'portion' && (
            <>
              <IconButton
                label={`Barang masuk ${item.menuName}`}
                icon={<Truck />}
                variant="ghost"
                size="sm"
                onClick={() => setEmergencyTarget(item)}
                className="text-success-700 hover:bg-success-50"
              />
              <IconButton
                label={`Riwayat ${item.menuName}`}
                icon={<History />}
                variant="ghost"
                size="sm"
                onClick={() => stock.openHistory(item.menuId)}
                className="text-neutral-600 hover:bg-neutral-100"
              />
              <IconButton
                label={`Tandai ${item.menuName} habis`}
                icon={<XCircle />}
                variant="ghost"
                size="sm"
                onClick={() => handleMarkHabis(item)}
                disabled={stock.markHabisPending}
                className="text-warning-700 hover:bg-warning-50"
              />
            </>
          )}
          {/* Pintasan ke Katalog Menu (khusus pemilik). */}
          {isOwner && (
            <IconButton
              label={`Buka ${item.menuName} di Menu`}
              icon={<ArrowUpRight />}
              variant="ghost"
              size="sm"
              onClick={() => navigate('/menu?focusMenuId=' + item.menuId)}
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
        extraFilters={
          <MenuTypeFilter selected={types} counts={stock.typeCounts} onToggle={toggleType} />
        }
        rightBadge={
          stock.lowCount > 0 ? (
            <Badge tone="warning" size="sm">
              {stock.lowCount} rendah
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
      {stock.isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <DataTable
          columns={columns}
          data={controls.view}
          rowKey={(item) => item.menuId}
          rowId={(item) => 'stock-row-' + item.menuId}
          rowClassName={(item) =>
            item.menuId === focusMenuId ? 'ring-2 ring-primary-400 ring-inset' : undefined
          }
          emptyTitle="Tidak ada item"
          emptyDescription={
            controls.activeFilterCount > 0
              ? 'Tidak ada item cocok dengan filter.'
              : 'Stok porsi belum ada.'
          }
          mobileCard={(item) => {
            const tracked = item.stockType === 'portion'
            return (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 flex items-start gap-3">
                    <MenuThumb imageUrl={item.imageUrl} />
                    <div className="min-w-0 flex-1">
                    <p className="font-medium text-neutral-900">{item.menuName}</p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-caption text-neutral-500">{item.category}</span>
                      {!tracked && (
                        <Badge tone="neutral" size="sm">
                          {item.stockType === 'linked' ? 'Ikut menu lain' : 'Tidak di-track'}
                        </Badge>
                      )}
                    </div>
                    {tracked && (
                      <p className="text-caption text-neutral-400">
                        {item.lastStockedAt ? relativeTime(item.lastStockedAt) : 'belum pernah di-stok'}
                        {isSameLocalDate(item.lastStockedAt) && ' · dicek hari ini'}
                      </p>
                    )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {tracked ? (
                      <>
                        <p
                          className={cn(
                            'text-title font-semibold tabular-nums',
                            item.currentQty != null && item.currentQty <= 0
                              ? 'text-danger-700'
                              : item.isLow
                                ? 'text-warning-700'
                                : 'text-neutral-900',
                          )}
                        >
                          {item.currentQty}
                        </p>
                        <p className="text-caption text-neutral-500">min {item.minStock}</p>
                      </>
                    ) : (
                      <p className="text-title font-semibold text-neutral-300">-</p>
                    )}
                  </div>
                </div>
                {tracked && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-neutral-100">
                    {item.suggestedRestockMorning > 0 ? (
                      <Badge tone="warning" size="sm">Saran +{item.suggestedRestockMorning}</Badge>
                    ) : (
                      <Badge tone="success" size="sm">Aman</Badge>
                    )}
                    <div className="inline-flex items-center gap-1">
                      <IconButton
                        label={`Riwayat ${item.menuName}`}
                        icon={<History />}
                        variant="ghost"
                        size="sm"
                        onClick={() => stock.openHistory(item.menuId)}
                        className="text-neutral-600"
                      />
                      <IconButton
                        label={`Barang masuk ${item.menuName}`}
                        icon={<Truck />}
                        variant="ghost"
                        size="sm"
                        onClick={() => setEmergencyTarget(item)}
                        className="text-success-700"
                      />
                      <IconButton
                        label={`Tandai ${item.menuName} habis`}
                        icon={<XCircle />}
                        variant="ghost"
                        size="sm"
                        onClick={() => handleMarkHabis(item)}
                        className="text-warning-700"
                      />
                      {isOwner && (
                        <IconButton
                          label={`Buka ${item.menuName} di Menu`}
                          icon={<ArrowUpRight />}
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate('/menu?focusMenuId=' + item.menuId)}
                          className="text-primary-700"
                        />
                      )}
                    </div>
                  </div>
                )}
                {!tracked && isOwner && (
                  <div className="flex items-center justify-end pt-1.5 border-t border-neutral-100">
                    <IconButton
                      label={`Buka ${item.menuName} di Menu`}
                      icon={<ArrowUpRight />}
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/menu?focusMenuId=' + item.menuId)}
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
          stocks={stock.portionStocks}
          isSubmitting={stock.restockPending}
          onSubmit={stock.restock}
          onClose={() => setShowRestockMorning(false)}
        />
      )}

      {showOpname && (
        <OpnameModal
          stocks={stock.portionStocks}
          isSubmitting={stock.opnamePending}
          onSubmit={stock.opname}
          onClose={() => setShowOpname(false)}
        />
      )}

      {emergencyTarget && (
        <EmergencyInModal
          stock={emergencyTarget}
          isSubmitting={stock.emergencyPending}
          onSubmit={stock.emergencyIn}
          onClose={() => setEmergencyTarget(null)}
        />
      )}

      <StockHistorySheet
        open={stock.historyMenuId != null}
        onOpenChange={(isOpen) => !isOpen && stock.closeHistory()}
        title={stock.historyDetail?.menuName ?? 'Riwayat stok'}
        subtitle={
          stock.historyDetail
            ? `Stok ${stock.historyDetail.currentQty ?? '-'} · min ${stock.historyDetail.minStock ?? '-'}`
            : undefined
        }
        isLoading={stock.historyLoading}
        movements={stock.historyMovements}
        unitSuffix="porsi"
      />
    </PageContainer>
  )
}

// ============================================================
// Modals — VIEW murni. Tiap modal pegang isian formnya sendiri, memvalidasi lewat
// lib/stockOpname, lalu memanggil onSubmit (aksi dari hook). Setelah berhasil, menutup
// diri. Toast sukses + penyegaran data ditangani hook; toast error validasi di sini.
// ============================================================

function RestockMorningModal({
  stocks,
  isSubmitting,
  onSubmit,
  onClose,
}: {
  stocks: PortionStockView[]
  isSubmitting: boolean
  onSubmit: (payload: RestockMorningPayload) => Promise<unknown>
  onClose: () => void
}) {
  const toast = useToast()
  const [qtyByMenu, setQtyByMenu] = useState<Record<number, number>>(() => {
    const initialQty: Record<number, number> = {}
    for (const item of stocks) {
      if (item.suggestedRestockMorning > 0) {
        initialQty[item.menuId] = item.suggestedRestockMorning
      }
    }
    return initialQty
  })

  const handleSubmit = async () => {
    const { items, error } = validateRestockItems(qtyByMenu)
    if (error) {
      toast.error(error)
      return
    }
    try {
      await onSubmit({ items })
      onClose()
    } catch {
      // Pesan error server sudah ditampilkan oleh hook.
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Restock Pagi"
      description="Input qty restock pagi untuk item yang akan ditambahkan."
      size="lg"
      footer={
        <Button variant="primary" size="md" fullWidth onClick={handleSubmit} loading={isSubmitting}>
          Simpan Restock
        </Button>
      }
    >
      <div className="space-y-2">
        {stocks.map((item) => (
          <div
            key={item.menuId}
            className="flex items-center gap-3 py-2 border-b border-neutral-100 last:border-0"
          >
            <span className="flex-1 truncate text-body-sm text-neutral-800">{item.menuName}</span>
            <span className="text-caption text-neutral-500 w-16 text-right tabular-nums">
              {item.currentQty}/{item.minStock}
            </span>
            <Input
              label={`Qty restock ${item.menuName}`}
              hideLabel
              type="number"
              inputMode="numeric"
              min={0}
              step={5}
              value={qtyByMenu[item.menuId] ?? ''}
              onChange={(event) =>
                setQtyByMenu((previousQty) => ({
                  ...previousQty,
                  [item.menuId]: Number(event.target.value) || 0,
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
  isSubmitting,
  onSubmit,
  onClose,
}: {
  stocks: PortionStockView[]
  isSubmitting: boolean
  onSubmit: (payload: OpnamePayload) => Promise<unknown>
  onClose: () => void
}) {
  const toast = useToast()
  const [qtyFisikByMenu, setQtyFisikByMenu] = useState<Record<number, number | ''>>({})

  const handleSubmit = async () => {
    const { items, error } = validateOpnameItems(qtyFisikByMenu)
    if (error) {
      toast.error(error)
      return
    }
    try {
      await onSubmit({ items, note: 'Opname' })
      onClose()
    } catch {
      // Pesan error server sudah ditampilkan oleh hook.
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Opname Stok Porsi"
      description="Isi qty fisik aktual untuk item yang dicek. Sistem akan hitung selisih + audit log."
      size="lg"
      footer={
        <Button variant="primary" size="md" fullWidth onClick={handleSubmit} loading={isSubmitting}>
          Konfirmasi Opname
        </Button>
      }
    >
      <div className="space-y-2">
        {stocks.map((item) => (
          <div
            key={item.menuId}
            className="flex items-center gap-3 py-2 border-b border-neutral-100 last:border-0"
          >
            <span className="flex-1 truncate text-body-sm text-neutral-800">{item.menuName}</span>
            <span className="text-caption text-neutral-500 w-16 text-right tabular-nums">
              sistem {item.currentQty}
            </span>
            <Input
              label={`Qty fisik ${item.menuName}`}
              hideLabel
              type="number"
              inputMode="numeric"
              min={0}
              value={qtyFisikByMenu[item.menuId] ?? ''}
              onChange={(event) =>
                setQtyFisikByMenu((previousQty) => ({
                  ...previousQty,
                  [item.menuId]: event.target.value === '' ? '' : Number(event.target.value),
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
  isSubmitting,
  onSubmit,
  onClose,
}: {
  stock: PortionStockView
  isSubmitting: boolean
  onSubmit: (payload: EmergencyInPayload) => Promise<unknown>
  onClose: () => void
}) {
  const toast = useToast()
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')

  const handleSubmit = async () => {
    const error = validateEmergencyQty(qty)
    if (error) {
      toast.error(error)
      return
    }
    try {
      await onSubmit({ menuId: stock.menuId, qty: Number(qty), note: note || undefined })
      onClose()
    } catch {
      // Pesan error server sudah ditampilkan oleh hook.
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={`Barang Masuk: ${stock.menuName}`}
      description="Restock darurat tengah hari."
      size="sm"
      footer={
        <Button variant="primary" size="md" fullWidth onClick={handleSubmit} loading={isSubmitting}>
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
          // Buang semua selain angka → tanda minus / titik tidak bisa diketik sama sekali
          // (barang masuk selalu positif). Guard di handleSubmit tetap ada sebagai jaring.
          onChange={(event) => setQty(event.target.value.replace(/[^0-9]/g, ''))}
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
