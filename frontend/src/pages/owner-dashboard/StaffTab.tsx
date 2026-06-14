// StaffTab REV 2.13 - tab "Kasir" dashboard ownerow.
// Performa Kasir (omzet/tx/ATV per pemilik shift) + Riwayat Setoran & Selisih
// (variance counted−system per business day). Fetch GET /dashboard/owner/staff.
//
// REV 2.14 (/laporan): tambah aksi "Review" inline untuk setoran berstatus
// submitted (owner-only di /laporan). Settlement.id tidak ada di staff endpoint,
// jadi di-resolve frontend-only via date→id map dari settlementService.list()
// (settlement unik per business day). `preview` = mode ringkas untuk beranda:
// hanya Riwayat Setoran 5 baris terbaru, tanpa Performa Kasir & tanpa tombol.
import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  dashboardService,
  type OwnerReportQuery,
  type CashierPerfRow,
  type SettlementHistoryRow,
} from '@/services/dashboardService'
import { settlementService } from '@/services/settlementService'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge, Skeleton, Button, DataTable, type DataTableColumn } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'

const isoDay = (dateString: string) => dateString.slice(0, 10)

function VarianceCell({ variance }: { variance: number }) {
  if (variance === 0) {
    return <Badge tone="success" variant="soft" size="sm">Pas</Badge>
  }
  return (
    <span className={`tabular-nums font-medium ${variance < 0 ? 'text-danger-700' : 'text-warning-700'}`}>
      {variance > 0 ? '+' : '−'}
      {formatCurrency(Math.abs(variance))}
    </span>
  )
}

function StatusBadge({ status }: { status: string }) {
  return status === 'reviewed' ? (
    <Badge tone="success" variant="soft" size="sm">Direview</Badge>
  ) : (
    <Badge tone="neutral" variant="soft" size="sm">Disetor</Badge>
  )
}

export default function StaffTab({
  period,
  preview = false,
  headerAction,
}: {
  period: OwnerReportQuery
  preview?: boolean
  headerAction?: React.ReactNode
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()

  const { data, isLoading, error } = useQuery({
    queryKey: ['ownerStaff', period],
    queryFn: () => dashboardService.getOwnerStaff(period),
  })

  // Resolusi settlement.id (untuk aksi review). Hanya perlu di mode penuh.
  const { data: allSettlements } = useQuery({
    queryKey: ['settlements', 'all'],
    queryFn: () => settlementService.list({}),
    enabled: !preview,
  })
  const idByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const settlement of allSettlements ?? []) {
      map.set(isoDay(settlement.date), settlement.id)
    }
    return map
  }, [allSettlements])

  const reviewMutation = useMutation({
    mutationFn: (id: number) => settlementService.review(id),
    onSuccess: () => {
      toast.success('Setoran ditandai sudah direview')
      queryClient.invalidateQueries({ queryKey: ['ownerStaff'] })
      queryClient.invalidateQueries({ queryKey: ['settlements'] })
      queryClient.invalidateQueries({ queryKey: ['settlement'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleReview = async (row: SettlementHistoryRow) => {
    const id = idByDate.get(isoDay(row.date))
    if (!id) {
      toast.error('Gagal menemukan data setoran. Coba muat ulang halaman.')
      return
    }
    const confirmed = await confirm({
      title: 'Tandai sudah direview?',
      description: `Setoran ${formatDate(row.date)} (${row.cashierName}) akan ditandai sebagai sudah direview.`,
      confirmText: 'Ya, Review',
      cancelText: 'Batal',
    })
    if (confirmed) {
      reviewMutation.mutate(id)
    }
  }

  if (error) {
    return (
      <div className="bg-danger-50 border border-danger-200 rounded-xl p-4 text-danger-700 text-body-sm">
        Gagal memuat: {(error as Error).message}
      </div>
    )
  }

  const cashierColumns: DataTableColumn<CashierPerfRow>[] = [
    { key: 'cashierName', header: 'Kasir', cell: (row) => <span className="font-medium text-neutral-900">{row.cashierName}</span> },
    { key: 'shiftCount', header: 'Shift', align: 'right', hideMobile: true, cell: (row) => <span className="tabular-nums">{row.shiftCount}</span> },
    { key: 'txCount', header: 'Transaksi', align: 'right', cell: (row) => <span className="tabular-nums">{row.txCount}</span> },
    { key: 'revenue', header: 'Omzet', align: 'right', cell: (row) => <span className="tabular-nums font-medium">{formatCurrency(row.revenue)}</span> },
    { key: 'atv', header: 'Rata-rata/tx', align: 'right', hideMobile: true, cell: (row) => <span className="tabular-nums text-neutral-600">{formatCurrency(row.atv)}</span> },
  ]

  const settlementColumns: DataTableColumn<SettlementHistoryRow>[] = [
    { key: 'date', header: 'Tanggal', cell: (row) => <span className="text-neutral-900">{formatDate(row.date)}</span> },
    { key: 'cashierName', header: 'Kasir', hideMobile: true, cell: (row) => row.cashierName },
    { key: 'totalCounted', header: 'Setor', align: 'right', cell: (row) => <span className="tabular-nums">{formatCurrency(row.totalCounted)}</span> },
    { key: 'variance', header: 'Selisih', align: 'right', cell: (row) => <VarianceCell variance={row.variance} /> },
    { key: 'status', header: 'Status', align: 'right', cell: (row) => <StatusBadge status={row.status} /> },
  ]

  // Kolom aksi review hanya di mode penuh (/laporan). Disetor → tombol Review;
  // sudah direview → strip kosong.
  if (!preview) {
    settlementColumns.push({
      key: 'action',
      header: '',
      align: 'right',
      cell: (row) =>
        row.status === 'reviewed' ? (
          <span className="text-caption text-neutral-400">—</span>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={(event) => {
              event.stopPropagation()
              void handleReview(row)
            }}
            disabled={reviewMutation.isPending}
          >
            Review
          </Button>
        ),
    })
  }

  const settlementData = preview
    ? (data?.settlementHistory ?? []).slice(0, 5)
    : data?.settlementHistory

  // ── Mode ringkas (beranda): hanya Riwayat Setoran 5 baris terbaru ──
  if (preview) {
    return (
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/60">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h3 className="text-title font-semibold text-neutral-900">Riwayat Setoran &amp; Selisih</h3>
          {headerAction}
        </div>
        <p className="text-caption text-neutral-500 mb-3">5 setoran terbaru · selisih = uang fisik − sistem</p>
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <DataTable
            columns={settlementColumns}
            data={settlementData}
            rowKey={(row) => row.date}
            emptyTitle="Belum ada setoran"
            emptyDescription="Settlement muncul setelah kasir tutup kasir & setorow."
            mobileCard={(row) => <SettlementMobileCard row={row} />}
          />
        )}
      </div>
    )
  }

  // ── Mode penuh (/laporan) ──
  return (
    <div className="space-y-4">
      {/* Performa Kasir */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/60">
        <h3 className="text-title font-semibold text-neutral-900 mb-1">Performa Kasir</h3>
        <p className="text-caption text-neutral-500 mb-3">Atribusi omzet = kasir pemilik shift</p>
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <DataTable
            columns={cashierColumns}
            data={data?.cashierPerformance}
            rowKey={(row) => row.cashierId}
            emptyTitle="Belum ada transaksi"
            emptyDescription="Data muncul setelah ada transaksi dibayar di periode ini."
            mobileCard={(row) => (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900 truncate">{row.cashierName}</p>
                  <p className="text-caption text-neutral-500">
                    {row.txCount} tx · {row.shiftCount} shift · avg {formatCurrency(row.atv)}
                  </p>
                </div>
                <p className="text-body-sm font-semibold text-neutral-900 tabular-nums shrink-0">{formatCurrency(row.revenue)}</p>
              </div>
            )}
          />
        )}
      </div>

      {/* Riwayat Setoran & Selisih */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/60">
        <h3 className="text-title font-semibold text-neutral-900 mb-1">Riwayat Setoran &amp; Selisih</h3>
        <p className="text-caption text-neutral-500 mb-3">
          Selisih = uang fisik − sistem (+ lebih / − kurang) · klik baris untuk detail
        </p>
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <DataTable
            columns={settlementColumns}
            data={settlementData}
            rowKey={(row) => row.date}
            onRowClick={() => navigate('/settlement')}
            emptyTitle="Belum ada setoran"
            emptyDescription="Settlement muncul di sini setelah kasir tutup kasir & setorow."
            mobileCard={(row) => <SettlementMobileCard row={row} onReview={() => void handleReview(row)} reviewing={reviewMutation.isPending} />}
          />
        )}
      </div>
    </div>
  )
}

function SettlementMobileCard({
  row,
  onReview,
  reviewing,
}: {
  row: SettlementHistoryRow
  onReview?: () => void
  reviewing?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="font-medium text-neutral-900">{formatDate(row.date)}</p>
        <p className="text-caption text-neutral-500">
          {row.cashierName} · setor {formatCurrency(row.totalCounted)}
        </p>
      </div>
      <div className="text-right shrink-0 space-y-1">
        <VarianceCell variance={row.variance} />
        <div>
          <StatusBadge status={row.status} />
        </div>
        {onReview && row.status !== 'reviewed' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={(event) => {
              event.stopPropagation()
              onReview()
            }}
            disabled={reviewing}
          >
            Review
          </Button>
        )}
      </div>
    </div>
  )
}
