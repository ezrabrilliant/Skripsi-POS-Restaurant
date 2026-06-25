// Halaman "Tutup Kasir" — sekarang berpusat pada RIWAYAT tutup kasir, bukan lagi form.
// Bagian utamanya = daftar setoran yang sudah pernah dilakukan (klik baris → rincian
// uang + bank seperti tampilan setelah selesai tutup kasir). Aksi tutup kasir-nya
// sendiri pindah ke tombol "Tutup Kasir" di pojok kanan yang membuka modal.
//
// Filter meniru halaman Riwayat Transaksi: chip cepat (Hari Ini/1 Minggu/1 Bulan/3 Bulan)
// + tanggal Dari–Sampai + dropdown Status. Daftar disaring di sisi frontend (jumlah
// setoran kecil, ~1 per hari) lewat lib/settlementHistory.
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, ChevronDown, Filter, Wallet, Plus, Pencil, CheckCircle } from 'lucide-react'
import { settlementService } from '@/services/settlementService'
import { filterSettlements } from '@/lib/settlementHistory'
import { templateRange, DATE_RANGE_TEMPLATES, type DateRangeTemplateKey } from '@/lib/dateRange'
import type { Settlement, SettlementStatus } from '@/types'
import { formatCurrency, formatDate, cn } from '@/lib/utils'
import {
  Button,
  IconButton,
  Combobox,
  Input,
  Badge,
  Skeleton,
  EmptyState,
  Sheet,
  Page,
  type ComboboxOption,
} from '@/design-system/primitives'
import { useIsMobile } from '@/design-system/hooks/useMediaQuery'
import CloseKasirModal from '@/components/shifts/CloseKasirModal'
import SettlementDetail from '@/components/shifts/SettlementDetail'
import ReviewSettlementModal from '@/components/shifts/ReviewSettlementModal'
import EditSettlementModal from '@/components/shifts/EditSettlementModal'
import { useAuthStore } from '@/stores/authStore'

const STATUS_OPTIONS: ComboboxOption[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'submitted', label: 'Disetor' },
  { value: 'reviewed', label: 'Direview' },
]

export default function SettlementPage() {
  const isMobile = useIsMobile()
  const { user } = useAuthStore()
  const isOwner = user?.role === 'owner'

  // Default = 1 bulan terakhir supaya halaman riwayat langsung ada isinya.
  const defaultRange = templateRange('month')
  const [fromDate, setFromDate] = useState(defaultRange.from)
  const [toDate, setToDate] = useState(defaultRange.to)
  const [filterStatus, setFilterStatus] = useState<SettlementStatus | 'all'>('all')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [closeModalOpen, setCloseModalOpen] = useState(false)
  // Setoran yang sedang ditinjau / diedit owner (null = modal tertutup).
  const [reviewTarget, setReviewTarget] = useState<Settlement | null>(null)
  const [editTarget, setEditTarget] = useState<Settlement | null>(null)
  // Baris riwayat yang sedang dibuka (boleh lebih dari satu sekaligus).
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set())

  const toggleExpanded = (id: number) =>
    setExpandedIds((previousIds) => {
      const nextIds = new Set(previousIds)
      if (nextIds.has(id)) {
        nextIds.delete(id)
      } else {
        nextIds.add(id)
      }
      return nextIds
    })

  // Ambil SEMUA setoran (backend kirim detail lengkap), lalu saring di sini.
  // [settlements.service.ts listSettlements]  (rincian per bank dihitung runtime → QUERY-DATABASE.md)
  //   SELECT s.*, c.name AS cashier_name, r.name AS reviewer_name
  //   FROM settlements s
  //   JOIN users c ON c.id = s.cashier_id            -- kasir penutup
  //   LEFT JOIN users r ON r.id = s.reviewer_id       -- owner reviewer (boleh NULL)
  //   ORDER BY s.date DESC, s.submitted_at DESC;
  //   -- rincian per metode (uang fisik 'counted' vs sistem 'system') untuk selisih:
  //   SELECT * FROM settlement_method_counts WHERE settlement_id = :id;
  const { data: settlements = [], isLoading } = useQuery({
    queryKey: ['settlements', 'list'],
    queryFn: () => settlementService.list({}),
    // Setelah tutup kasir lewat modal, daftar harus ikut ter-update → paksa muat ulang.
    refetchOnMount: 'always',
  })

  const visibleSettlements = useMemo(
    () =>
      filterSettlements(settlements, {
        fromDate,
        toDate,
        status: filterStatus,
      }),
    [settlements, fromDate, toDate, filterStatus],
  )

  const applyTemplate = (key: DateRangeTemplateKey) => {
    const range = templateRange(key)
    setFromDate(range.from)
    setToDate(range.to)
  }

  // Template mana yang persis cocok dengan rentang aktif (untuk menandai chip).
  const activeTemplate =
    DATE_RANGE_TEMPLATES.find((template) => {
      const range = templateRange(template.key)
      return range.from === fromDate && range.to === toDate
    })?.key ?? null

  // Hitung filter aktif (selain default 1 bulan) untuk angka di tombol Filter mobile.
  const isDefaultRange = activeTemplate === 'month'
  const activeFilterCount =
    (filterStatus !== 'all' ? 1 : 0) + (!isDefaultRange ? 1 : 0)

  const resetFilter = () => {
    const range = templateRange('month')
    setFromDate(range.from)
    setToDate(range.to)
    setFilterStatus('all')
  }

  const filterContent = (
    <div className="space-y-3">
      {/* Chip rentang cepat */}
      <div className="flex flex-wrap gap-2">
        {DATE_RANGE_TEMPLATES.map((template) => (
          <Button
            key={template.key}
            variant={activeTemplate === template.key ? 'primary' : 'outline'}
            size="sm"
            onClick={() => applyTemplate(template.key)}
          >
            {template.label}
          </Button>
        ))}
      </div>
      {/* Rentang manual + status */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          label="Dari"
          type="date"
          value={fromDate}
          max={toDate}
          onChange={(event) => setFromDate(event.target.value)}
        />
        <Input
          label="Sampai"
          type="date"
          value={toDate}
          min={fromDate}
          onChange={(event) => setToDate(event.target.value)}
        />
        <Combobox
          label="Status"
          value={filterStatus}
          onValueChange={(value) => setFilterStatus(value as SettlementStatus | 'all')}
          options={STATUS_OPTIONS}
          searchPlaceholder="Cari status..."
        />
      </div>
    </div>
  )

  return (
    <Page
      title="Tutup Kasir"
      subtitle={`${visibleSettlements.length} riwayat setoran`}
      actions={
        <div className="flex items-center gap-2">
          {isMobile && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Filter className="w-4 h-4" />}
              onClick={() => setFilterSheetOpen(true)}
            >
              Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => setCloseModalOpen(true)}
          >
            Tutup Kasir
          </Button>
        </div>
      }
    >
      {/* Filter desktop tampil langsung */}
      {!isMobile && (
        <div className="bg-white rounded-xl p-3 border border-neutral-200/60">
          {filterContent}
        </div>
      )}

      {/* Daftar riwayat */}
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : visibleSettlements.length === 0 ? (
        <EmptyState
          icon={<Wallet />}
          title="Belum ada riwayat setoran"
          description="Setoran muncul di sini setelah tutup kasir. Tekan 'Tutup Kasir' untuk mulai."
        />
      ) : (
        <div className="bg-white rounded-xl divide-y divide-neutral-100 border border-neutral-200/60 overflow-hidden">
          {visibleSettlements.map((settlement) => (
            <SettlementRow
              key={settlement.id}
              settlement={settlement}
              expanded={expandedIds.has(settlement.id)}
              onToggle={() => toggleExpanded(settlement.id)}
              isOwner={isOwner}
              onReview={() => setReviewTarget(settlement)}
              onEdit={() => setEditTarget(settlement)}
            />
          ))}
        </div>
      )}

      {/* Filter Sheet untuk mobile */}
      <Sheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        title="Filter Riwayat"
        description="Sesuaikan rentang tanggal & status."
      >
        <div className="px-4 py-3 space-y-3">
          {filterContent}
          <div className="flex gap-2 pt-2">
            <Button variant="outline" size="md" fullWidth onClick={resetFilter}>
              Reset
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              onClick={() => setFilterSheetOpen(false)}
            >
              Terapkan
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Modal aksi tutup kasir.
          [createSettlement] UPDATE shifts (tutup) → INSERT settlements → INSERT settlement_method_counts.  detail: QUERY-DATABASE.md */}
      <CloseKasirModal open={closeModalOpen} onClose={() => setCloseModalOpen(false)} />

      {/* Aksi owner pada setoran yang sudah ada: review (lihat rincian dulu) & edit. */}
      {/* [reviewSettlement] UPDATE settlements SET status='reviewed', reviewer_id, reviewed_at WHERE id=:id */}
      <ReviewSettlementModal settlement={reviewTarget} onClose={() => setReviewTarget(null)} />
      {/* [updateSettlementCounts] UPDATE settlement_method_counts SET counted ... + tandai reviewed.  detail: QUERY-DATABASE.md */}
      <EditSettlementModal settlement={editTarget} onClose={() => setEditTarget(null)} />
    </Page>
  )
}

// Satu baris riwayat setoran. Header ringkas; klik → buka rincian (SettlementDetail).
function SettlementRow({
  settlement,
  expanded,
  onToggle,
  isOwner,
  onReview,
  onEdit,
}: {
  settlement: Settlement
  expanded: boolean
  onToggle: () => void
  isOwner: boolean
  onReview: () => void
  onEdit: () => void
}) {
  const variance = settlement.totalVariance
  const isReviewed = settlement.status === 'reviewed'

  return (
    <div className={cn(expanded && 'bg-neutral-50/50')}>
      <div className="flex items-center hover:bg-neutral-50 transition-colors">
        {/* Area klik untuk buka/tutup rincian */}
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 min-w-0 text-left p-3 sm:p-4 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 focus-visible:ring-inset"
        >
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-neutral-900">{formatDate(settlement.date)}</span>
              <Badge tone={isReviewed ? 'success' : 'neutral'} variant="soft" size="sm">
                {isReviewed ? 'Direview' : 'Disetor'}
              </Badge>
            </div>
            <p className="text-caption text-neutral-500 mt-0.5">{settlement.cashierName}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-semibold text-neutral-900 tabular-nums">
              {formatCurrency(settlement.totalCounted)}
            </p>
            <VarianceLabel variance={variance} />
          </div>
        </button>

        {/* Aksi owner langsung di baris (tanpa perlu expand), di sebelah nominal &
            selisih. Setoran 'Disetor' bisa Review + Edit; yang sudah 'Direview' cukup
            Edit. Kasir tidak melihat tombol. */}
        {isOwner && (
          <div className="flex items-center gap-1 pr-2 sm:pr-3 shrink-0">
            {!isReviewed && (
              <IconButton
                variant="outline"
                size="sm"
                label="Review setoran"
                icon={<CheckCircle />}
                onClick={onReview}
                className="!text-primary-700 hover:!bg-primary-50"
              />
            )}
            <IconButton
              variant="outline"
              size="sm"
              label="Edit setoran"
              icon={<Pencil />}
              onClick={onEdit}
            />
          </div>
        )}
      </div>

      {expanded && (
        <div className="px-3 sm:px-4 pb-4 pl-9 sm:pl-10 -mt-1">
          <div className="rounded-lg border border-neutral-200/60 bg-white p-3 sm:p-4">
            <SettlementDetail settlement={settlement} />
          </div>
        </div>
      )}
    </div>
  )
}

// Label selisih: "Pas" kalau 0, atau +/− berwarna (lebih = biru, kurang = merah).
function VarianceLabel({ variance }: { variance: number }) {
  if (variance === 0) {
    return <span className="text-caption font-medium text-success-700">Pas</span>
  }
  return (
    <span
      className={cn(
        'text-caption font-medium tabular-nums',
        variance > 0 ? 'text-primary-700' : 'text-danger-700',
      )}
    >
      {variance > 0 ? '+' : '−'}
      {formatCurrency(Math.abs(variance))}
    </span>
  )
}
