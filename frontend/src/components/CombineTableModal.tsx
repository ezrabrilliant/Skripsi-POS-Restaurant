// CombineTableModal — jendela "Gabung Meja" (menggabungkan tagihan dua meja jadi satu).
//
// Dipakai dari dua tempat (cara kerjanya sama):
//   - Dari halaman Status Meja (menu "⋮" di meja terisi): meja ini jadi SUMBER yang
//     akan kosong; kasir memilih meja TUJUAN.
//   - Dari jendela Pembayaran ("Gabung Meja Lain"): meja yang sedang dibayar jadi
//     TUJUAN; kasir memilih meja SUMBER.
//
// Saat satu meja dipilih sebagai partner, SEMUA pesanan terbuka di meja itu ikut
// dipindahkan (satu meja bisa punya beberapa pesanan). Pesanan tujuan = pesanan
// tertua di meja tujuan.
//
// Catatan: meja yang sudah dibayar sebagian TIDAK boleh jadi sumber (pembayaran yang
// sudah masuk akan hilang dari tagihan gabungan). Daftar disaring hari ini saja.

import { useMemo, useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Link2, Loader2, Inbox, Check, Clock, ShoppingBag } from 'lucide-react'
import { transactionService, type MergePayload } from '@/services/transactionService'
import type { Transaction } from '@/types'
import { formatCurrency, formatTime, cn } from '@/lib/utils'
import { Dialog, Button, Badge, EmptyState } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'

interface CombineTableModalProps {
  /** Dipicu dari Status Meja: meja ini jadi sumber. Kasir memilih meja TUJUAN. */
  sourceTableId?: number
  /** Dipicu dari Pembayaran: meja ini jadi tujuan. Kasir memilih meja SUMBER. */
  targetTableId?: number
  onClose: () => void
  onSuccess: () => void
}

interface TableGroup {
  tableNumber: number
  transactions: Transaction[]
  totalSubtotal: number
  oldestTransactionId: number
  oldestCreatedAt: string
  /** Ada minimal 1 pesanan di meja ini yang sudah dibayar sebagian. Meja seperti ini
   *  TIDAK boleh jadi SUMBER gabungan - pembayaran yang sudah tercatat tidak ikut
   *  terhitung di tagihan gabungan (uangnya hilang). */
  hasPartialPayment: boolean
}

// Kelompokkan pesanan terbuka per meja (abaikan yang sudah digabung). Tiap kelompok
// dilengkapi total + pesanan tertua + apakah ada pembayaran sebagian.
function groupOpenTransactionsByTable(transactions: Transaction[]): TableGroup[] {
  const transactionsByTable = new Map<number, Transaction[]>()
  for (const transaction of transactions) {
    if (transaction.tableNumber === null || transaction.mergedIntoId !== null) continue
    const existing = transactionsByTable.get(transaction.tableNumber)
    if (existing) existing.push(transaction)
    else transactionsByTable.set(transaction.tableNumber, [transaction])
  }
  const groups: TableGroup[] = []
  for (const [tableNumber, tableTransactions] of transactionsByTable.entries()) {
    const sorted = [...tableTransactions].sort((transactionA, transactionB) =>
      transactionA.createdAt < transactionB.createdAt ? -1 : 1,
    )
    groups.push({
      tableNumber,
      transactions: sorted,
      totalSubtotal: sorted.reduce((sum, transaction) => sum + transaction.subtotal, 0),
      oldestTransactionId: sorted[0]!.id,
      oldestCreatedAt: sorted[0]!.createdAt,
      hasPartialPayment: sorted.some((transaction) => transaction.payments.length > 0),
    })
  }
  return groups.sort((groupA, groupB) => groupA.tableNumber - groupB.tableNumber)
}

export default function CombineTableModal({
  sourceTableId,
  targetTableId,
  onClose,
  onSuccess,
}: CombineTableModalProps) {
  const toast = useToast()
  const [partnerTableNumber, setPartnerTableNumber] = useState<number | null>(null)

  // Tepat salah satu dari sourceTableId / targetTableId yang diisi.
  const selfTableNumber = sourceTableId ?? targetTableId
  const flowMode: 'pickTarget' | 'pickSource' =
    sourceTableId !== undefined ? 'pickTarget' : 'pickSource'

  const today = new Date().toISOString().substring(0, 10)
  // Pakai kunci cache yang sama dengan halaman Status Meja supaya datanya konsisten
  // (pesanan baru langsung muncul, tidak basi).
  const { data: openTransactions = [], isLoading } = useQuery({
    queryKey: ['transactions', 'open-today'],
    queryFn: () =>
      transactionService.list({
        status: 'open',
        orderType: 'dineIn',
        date: today,
      }),
    refetchOnMount: 'always',
  })

  const allGroups = useMemo(() => groupOpenTransactionsByTable(openTransactions), [openTransactions])
  const selfGroup = useMemo(
    () => allGroups.find((group) => group.tableNumber === selfTableNumber) ?? null,
    [allGroups, selfTableNumber],
  )
  const candidateGroups = useMemo(
    () => allGroups.filter((group) => group.tableNumber !== selfTableNumber),
    [allGroups, selfTableNumber],
  )
  const selectedPartner = useMemo(
    () => candidateGroups.find((group) => group.tableNumber === partnerTableNumber) ?? null,
    [candidateGroups, partnerTableNumber],
  )

  // Mode "pilih tujuan": meja ini adalah sumber yang dipindah. Kalau sudah ada
  // pembayaran sebagian, gabungan dilarang (uangnya akan hilang dari tagihan tujuan)
  // -> blokir submit + beri alasan.
  const selfBlockedAsSource =
    flowMode === 'pickTarget' && (selfGroup?.hasPartialPayment ?? false)

  const merge = useMutation({
    mutationFn: (payload: MergePayload) => transactionService.merge(payload),
    onSuccess: () => {
      const message =
        flowMode === 'pickTarget'
          ? `Meja ${selfTableNumber} digabungkan ke Meja ${partnerTableNumber}`
          : `Meja ${partnerTableNumber} digabungkan ke Meja ${selfTableNumber}`
      toast.success(message)
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleSubmit = () => {
    if (!selectedPartner || !selfGroup || selfBlockedAsSource) return
    // Tentukan sumber vs tujuan sesuai mode.
    // sumber = SEMUA pesanan di meja sumber. tujuan = pesanan tertua di meja tujuan.
    let sourceIds: number[]
    let targetId: number
    if (flowMode === 'pickTarget') {
      // Meja ini = sumber, partner = tujuan.
      sourceIds = selfGroup.transactions.map((transaction) => transaction.id)
      targetId = selectedPartner.oldestTransactionId
    } else {
      // Meja ini = tujuan, partner = sumber.
      sourceIds = selectedPartner.transactions.map((transaction) => transaction.id)
      targetId = selfGroup.oldestTransactionId
    }
    merge.mutate({ sourceIds, targetId })
  }

  const combinedSubtotal =
    selfGroup && selectedPartner ? selfGroup.totalSubtotal + selectedPartner.totalSubtotal : 0

  const title =
    flowMode === 'pickTarget'
      ? `Gabungkan Meja ${selfTableNumber} ke meja lain`
      : `Gabung meja lain ke Meja ${selfTableNumber}`

  const description =
    flowMode === 'pickTarget'
      ? `Pesanan Meja ${selfTableNumber} akan dipindahkan ke meja tujuan. Meja ${selfTableNumber} jadi kosong setelah digabung.`
      : `Pesanan meja sumber akan dipindahkan ke Meja ${selfTableNumber}. Meja sumber jadi kosong setelah digabung.`

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={
        <span className="inline-flex items-center gap-2">
          <Link2 className="w-5 h-5 text-primary-600" />
          {title}
        </span>
      }
      description={description}
      size="lg"
      preventOutsideClose={merge.isPending}
      footer={
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={handleSubmit}
          loading={merge.isPending}
          disabled={!selectedPartner || !selfGroup || selfBlockedAsSource}
        >
          {selfBlockedAsSource
            ? `Meja ${selfTableNumber} sudah ada pembayaran sebagian, tidak bisa digabung`
            : !selectedPartner
              ? 'Pilih meja partner dulu'
              : flowMode === 'pickTarget'
                ? `Pindahkan Meja ${selfTableNumber} → Meja ${partnerTableNumber}`
                : `Pindahkan Meja ${partnerTableNumber} → Meja ${selfTableNumber}`}
        </Button>
      }
    >
      <div className="space-y-3">
        {/* Ringkasan meja ini */}
        {selfGroup ? (
          <div className="bg-primary-50/50 border border-primary-100 rounded-xl p-3">
            <p className="text-label text-neutral-600 mb-1">
              {flowMode === 'pickTarget' ? 'Meja sumber (akan kosong)' : 'Meja tujuan (penerima)'}
            </p>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-body font-semibold text-neutral-900">
                Meja {selfGroup.tableNumber}
                <Badge tone="primary" size="sm" className="ml-2">
                  {selfGroup.transactions.length} pesanan
                </Badge>
              </p>
              <p className="text-body text-neutral-700 tabular-nums">
                {formatCurrency(selfGroup.totalSubtotal)}
              </p>
            </div>
            {selfBlockedAsSource && (
              <p className="text-caption text-warning-700 mt-2">
                Meja {selfGroup.tableNumber} sudah ada pembayaran sebagian. lunasi atau hapus
                pembayarannya dulu sebelum digabung ke meja lain.
              </p>
            )}
          </div>
        ) : (
          <div className="bg-warning-50 border border-warning-200 rounded-xl p-3 text-body-sm text-warning-800">
            Meja {selfTableNumber} sudah tidak punya pesanan open. Tutup modal ini.
          </div>
        )}

        {/* Daftar meja partner */}
        <div>
          <p className="text-label text-neutral-700 mb-2">
            Pilih meja partner ({candidateGroups.length} tersedia)
          </p>
          {isLoading ? (
            <div className="text-center py-6 text-neutral-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto" />
            </div>
          ) : candidateGroups.length === 0 ? (
            <EmptyState
              icon={<Inbox />}
              title="Tidak ada meja lain yang terisi"
              description="Gabung Meja butuh minimal 2 meja terisi pada waktu bersamaan."
              compact
            />
          ) : (
            <div className="space-y-2">
              {candidateGroups.map((group) => {
                const checked = partnerTableNumber === group.tableNumber
                // Meja partner jadi SUMBER hanya di mode "pilih sumber" (partner dipindah
                // ke meja ini). Di mode itu, meja yang sudah dibayar sebagian tidak boleh
                // digabung -> dinonaktifkan. (Di mode "pilih tujuan" partner adalah penerima,
                // jadi pembayarannya aman & tetap boleh dipilih.)
                const partnerWouldBeSource = flowMode === 'pickSource'
                const disabledForPayment = partnerWouldBeSource && group.hasPartialPayment
                return (
                  <button
                    key={group.tableNumber}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    disabled={disabledForPayment}
                    onClick={() => !disabledForPayment && setPartnerTableNumber(group.tableNumber)}
                    className={cn(
                      'w-full text-left flex items-center gap-3 p-3 rounded-lg transition-colors min-h-[60px]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 focus-visible:ring-offset-1',
                      disabledForPayment
                        ? 'bg-neutral-50/60 border border-neutral-200/60 opacity-60 cursor-not-allowed'
                        : checked
                          ? 'bg-primary-50 border border-primary-300'
                          : 'bg-neutral-50/80 border border-neutral-200/60 hover:bg-neutral-100',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'h-[18px] w-[18px] shrink-0 rounded-full border-2 flex items-center justify-center transition-colors',
                        checked && !disabledForPayment
                          ? 'bg-primary-600 border-primary-600 text-white'
                          : 'bg-white border-neutral-300',
                      )}
                    >
                      {checked && !disabledForPayment && <Check className="h-3 w-3" strokeWidth={3.5} />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-body-sm font-medium text-neutral-900 inline-flex items-center gap-2">
                        Meja {group.tableNumber}
                        <Badge tone="neutral" size="sm">
                          <ShoppingBag className="w-3 h-3" />
                          {group.transactions.length} pesanan
                        </Badge>
                      </p>
                      {disabledForPayment ? (
                        <p className="text-caption text-warning-700 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          Sudah ada pembayaran sebagian, selesaikan pembayaran terlebih dahulu sebelum digabung.
                        </p>
                      ) : (
                        <p className="text-caption text-neutral-500 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          Sejak {formatTime(group.oldestCreatedAt)}
                        </p>
                      )}
                    </div>
                    <span className="text-body-sm font-medium text-neutral-800 whitespace-nowrap tabular-nums">
                      {formatCurrency(group.totalSubtotal)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Pratinjau total setelah digabung */}
        {selectedPartner && selfGroup && (
          <div className="bg-success-50 border border-success-200 rounded-xl p-3">
            <p className="text-label text-neutral-600">
              Total subtotal setelah digabung
            </p>
            <p className="text-display text-success-700 tabular-nums mt-0.5">
              {formatCurrency(combinedSubtotal)}
            </p>
            <p className="text-caption text-neutral-500 mt-0.5">
              PB1 10% dihitung saat pembayaran di meja tujuan.
            </p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
