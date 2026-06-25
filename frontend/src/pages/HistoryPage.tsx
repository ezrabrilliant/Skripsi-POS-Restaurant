// Halaman Riwayat Transaksi. Menampilkan daftar transaksi yang bisa disaring per
// status / tanggal / jenis pesanan. Dibuat ramah HP (tampilan kartu). Klik satu baris
// untuk membuka detail item + rincian pembayarannya.
//
// Pesanan yang digabung ditandai dengan label yang bisa diklik untuk melompat ke
// pesanan terkait (asal ↔ tujuan gabungan).

import { Fragment, useState } from 'react'
import {
  ChevronRight,
  ChevronDown,
  Ban,
  MoreVertical,
  Filter,
  Receipt,
  Link2,
  Wallet,
} from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import PaymentModal from '@/components/PaymentModal'
import { useHistoryData } from '@/features/history/useHistoryData'
import { ORDER_TYPE_LABELS } from '@/types'
import type { TransactionStatus, OrderType, Transaction } from '@/types'
import { formatCurrency, formatDateTime, cn } from '@/lib/utils'
import { DATE_RANGE_TEMPLATES } from '@/lib/dateRange'
import {
  Button,
  Input,
  Combobox,
  Badge,
  Skeleton,
  EmptyState,
  Sheet,
  DropdownMenu,
  Page,
  type ComboboxOption,
  type DropdownItem,
} from '@/design-system/primitives'
import { useIsMobile } from '@/design-system/hooks/useMediaQuery'

const STATUS_OPTIONS: ComboboxOption[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'open', label: 'Open' },
  { value: 'paid', label: 'Dibayar' },
  { value: 'void', label: 'Void' },
]

const ORDER_TYPE_OPTIONS: ComboboxOption[] = [
  { value: 'all', label: 'Semua tipe' },
  { value: 'dineIn', label: 'Dine-in' },
  { value: 'takeaway', label: 'Takeaway' },
]

const STATUS_TONE: Record<TransactionStatus, 'success' | 'warning' | 'neutral'> = {
  paid: 'success',
  open: 'warning',
  void: 'neutral',
}

export default function HistoryPage() {
  const isMobile = useIsMobile()
  // Semua data + aksi halaman ada di controller useHistoryData. View ini hanya merakit
  // tampilan + satu ingatan UI lokal: panel Filter di layar HP sedang terbuka/tertutup.
  const history = useHistoryData()
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)

  // Isi panel filter (chip rentang + tanggal Dari/Sampai + status + tipe). Dipakai dua
  // tempat: kotak filter desktop dan panel geser mobile.
  const filterContent = (
    <div className="space-y-3">
      {/* Rentang cepat (chip) */}
      <div className="flex flex-wrap gap-2">
        {DATE_RANGE_TEMPLATES.map((template) => (
          <Button
            key={template.key}
            variant={history.activeTemplate === template.key ? 'primary' : 'outline'}
            size="sm"
            onClick={() => history.applyTemplate(template.key)}
          >
            {template.label}
          </Button>
        ))}
      </div>
      {/* Rentang manual + filter lain */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="Dari"
          type="date"
          value={history.fromDate}
          max={history.toDate}
          onChange={(event) => history.setFromDate(event.target.value)}
        />
        <Input
          label="Sampai"
          type="date"
          value={history.toDate}
          min={history.fromDate}
          onChange={(event) => history.setToDate(event.target.value)}
        />
        <Combobox
          label="Status"
          value={history.filterStatus}
          onValueChange={(value) => history.setFilterStatus(value as TransactionStatus | 'all')}
          options={STATUS_OPTIONS}
          searchPlaceholder="Cari status..."
        />
        <Combobox
          label="Tipe Order"
          value={history.filterOrderType}
          onValueChange={(value) => history.setFilterOrderType(value as OrderType | 'all')}
          options={ORDER_TYPE_OPTIONS}
          searchPlaceholder="Cari tipe..."
        />
      </div>
    </div>
  )

  return (
    <Page
      title="Riwayat Transaksi"
      subtitle={
        <>
          {history.transactions.length} transaksi · total dibayar{' '}
          <span className="font-medium text-neutral-900 tabular-nums">
            {formatCurrency(history.totalRevenue)}
          </span>
        </>
      }
      actions={
        isMobile ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Filter className="w-4 h-4" />}
            onClick={() => setFilterSheetOpen(true)}
          >
            Filter{history.activeFilterCount > 0 ? ` (${history.activeFilterCount})` : ''}
          </Button>
        ) : undefined
      }
    >
        {/* Filter desktop inline */}
        {!isMobile && (
          <div className="bg-white rounded-xl p-3 border border-neutral-200/60">
            {filterContent}
          </div>
        )}

        {/* List */}
        {history.isLoading ? (
          <Skeleton className="h-64" />
        ) : history.transactions.length === 0 ? (
          <EmptyState
            icon={<Receipt />}
            title="Tidak ada transaksi"
            description="Tidak ditemukan transaksi pada filter di atas."
          />
        ) : (
          <div className="bg-white rounded-xl divide-y divide-neutral-100 border border-neutral-200/60 overflow-hidden">
            {history.transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                mergedSources={history.mergedSourcesFor(transaction.id)}
                expanded={history.isExpanded(transaction.id)}
                onToggle={() => history.toggleExpanded(transaction.id)}
                onVoid={() => history.handleVoid(transaction)}
                onPay={() => history.setPayTransaction(transaction)}
                onScrollToTx={history.handleScrollToTx}
                labelForMethod={history.labelForMethod}
              />
            ))}
          </div>
        )}

        {/* Filter Sheet mobile */}
        <Sheet
          open={filterSheetOpen}
          onOpenChange={setFilterSheetOpen}
          title="Filter Transaksi"
          description="Sesuaikan kriteria pencarian."
        >
          <div className="px-4 py-3 space-y-3">
            {filterContent}
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                size="md"
                fullWidth
                onClick={history.resetFilter}
              >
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

        {history.payTransaction && (
          <PaymentModal
            transactionId={history.payTransaction.id}
            tableNumber={history.payTransaction.tableNumber ?? null}
            candidateSourceIds={[]}
            allowCombine={history.payAllowCombine}
            onClose={() => history.setPayTransaction(null)}
            onSuccess={history.handlePaymentSuccess}
          />
        )}
    </Page>
  )
}

function TransactionRow({
  transaction,
  mergedSources,
  expanded,
  onToggle,
  onVoid,
  onPay,
  onScrollToTx,
  labelForMethod,
}: {
  transaction: Transaction
  /** Objek Tx source yang di-merge ke Tx ini (merge target). Kosong = bukan target. */
  mergedSources: Transaction[]
  expanded: boolean
  onToggle: () => void
  onVoid: () => void
  /** Buka PaymentModal untuk Tx open ini (dibayar lewat Riwayat). */
  onPay: () => void
  onScrollToTx: (id: number) => void
  /** Cari label metode bayar dari kodenya (kalau tak ketemu, pakai kode huruf besar). */
  labelForMethod: (code: string) => string
}) {
  // Izin batalkan tergantung status + role:
  //  - order belum dibayar (open) -> waiter atau owner (kasir tidak boleh)
  //  - order sudah dibayar (paid) -> owner saja
  const { user } = useAuthStore()
  const role = user?.role
  const canVoidByRole =
    transaction.status === 'paid'
      ? role === 'owner'
      : role === 'waiter' || role === 'owner'
  const canVoid = transaction.status !== 'void' && canVoidByRole
  // Bayar hanya untuk Tx open yang BUKAN merge-source (source dibayar via parent —
  // konsisten dgn cascade addPayment). Merge target & single tetap bisa dibayar.
  const canPay = transaction.status === 'open' && transaction.mergedIntoId === null
  const isMergedSource = transaction.mergedIntoId !== null
  const isMergedTarget = mergedSources.length > 0
  const hasMergeRelation = isMergedSource || isMergedTarget
  const mergedFromIds = mergedSources.map((source) => source.id)

  // Merge target: subtotal + jumlah item ditampilkan agregat (own + semua source)
  // supaya breakdown item rekonsiliasi ke transaction.total (yang sudah aggregate-based saat
  // pembayaran). Non-target: pakai nilai sendiri seperti biasa.
  const sourcesSubtotal = mergedSources.reduce((sum, source) => sum + source.subtotal, 0)
  const sourcesItemCount = mergedSources.reduce((sum, source) => sum + source.items.length, 0)
  const displaySubtotal = isMergedTarget ? transaction.subtotal + sourcesSubtotal : transaction.subtotal
  const displayItemCount = transaction.items.length + (isMergedTarget ? sourcesItemCount : 0)

  const menuItems: DropdownItem[] = []
  if (canVoid) {
    menuItems.push({
      label: 'Batalkan Transaksi',
      icon: <Ban />,
      onSelect: onVoid,
      danger: true,
    })
  }

  // Susun teks pembayaran dari daftar pembayaran. Satu kali bayar tampil ringkas
  // ("Tunai" / "EDC BCA"); kalau dicicil beberapa metode tampil "Tunai + QRIS".
  const paymentsLabel = transaction.payments.length > 0
    ? transaction.payments
        .map((payment) => (payment.bank ? `${labelForMethod(payment.method)} ${payment.bank}` : labelForMethod(payment.method)))
        .join(' + ')
    : null

  return (
    <div
      data-tx-row={transaction.id}
      className={cn(expanded && 'bg-neutral-50/50', 'scroll-mt-4')}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 min-w-0 text-left p-3 sm:p-4 flex items-center gap-2 hover:bg-neutral-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 focus-visible:ring-inset"
        >
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-neutral-900 tabular-nums inline-flex items-center gap-1">
                #{transaction.id}
                {hasMergeRelation && (
                  <Link2
                    className="w-3.5 h-3.5 text-primary-600"
                    aria-label="Transaksi terkait merge"
                  />
                )}
              </span>
              <Badge tone="neutral" size="sm">
                {ORDER_TYPE_LABELS[transaction.orderType]}
                {transaction.tableNumber && ` · Meja ${transaction.tableNumber}`}
              </Badge>
              <Badge tone={STATUS_TONE[transaction.status]} size="sm">
                {transaction.status}
              </Badge>
              {paymentsLabel && (
                <span className="text-caption text-neutral-500">{paymentsLabel}</span>
              )}
            </div>
            <div className="text-caption text-neutral-500 mt-0.5">
              {formatDateTime(transaction.createdAt)} · oleh {transaction.createdByName}
              {transaction.createdByName !== transaction.shiftCashierName && (
                <span className="text-neutral-400"> · shift {transaction.shiftCashierName}</span>
              )}
            </div>
          </div>
          <div className="text-right shrink-0">
            {isMergedSource ? (
              // Pesanan yang sudah digabung ke meja lain: totalnya 0 (dibayar di pesanan
              // tujuan). Tampilkan label "Digabung" supaya tidak terlihat seperti belum bayar.
              <p className="font-medium text-neutral-500 italic text-body-sm">Digabung</p>
            ) : (
              <p className="font-semibold text-neutral-900 tabular-nums">
                {formatCurrency(transaction.total || transaction.subtotal)}
              </p>
            )}
            <p className="text-caption text-neutral-500">{displayItemCount} item</p>
          </div>
        </button>
        {canPay && (
          <div className="flex items-center pr-1 sm:pr-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Wallet className="w-4 h-4" />}
              onClick={onPay}
            >
              Bayar
            </Button>
          </div>
        )}
        {menuItems.length > 0 && (
          <div className="flex items-center pr-3 sm:pr-4">
            <DropdownMenu
              trigger={
                <button
                  type="button"
                  aria-label="Aksi"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              }
              items={menuItems}
              align="end"
            />
          </div>
        )}
      </div>

      {expanded && (
        <div className="px-3 sm:px-4 pb-4 pl-9 sm:pl-10 -mt-1 space-y-3">
          {/* Label gabungan yang bisa diklik untuk melompat ke pesanan terkait. */}
          {hasMergeRelation && (
            <div className="flex flex-wrap items-center gap-2">
              {isMergedTarget && (
                <div className="inline-flex items-center gap-1.5 flex-wrap rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5">
                  <Link2 className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                  <span className="text-caption text-primary-800">Gabungan dari:</span>
                  {mergedFromIds.map((sourceId) => (
                    <button
                      key={sourceId}
                      type="button"
                      onClick={() => onScrollToTx(sourceId)}
                      className="text-caption font-semibold tabular-nums text-primary-700 hover:text-primary-800 hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 rounded px-0.5"
                    >
                      #{sourceId}
                    </button>
                  ))}
                </div>
              )}
              {isMergedSource && transaction.mergedIntoId !== null && (
                <button
                  type="button"
                  onClick={() => onScrollToTx(transaction.mergedIntoId!)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
                >
                  <Link2 className="w-3.5 h-3.5 text-neutral-600" />
                  <span className="text-caption text-neutral-700">Tergabung ke</span>
                  <span className="text-caption font-semibold tabular-nums text-primary-700">
                    #{transaction.mergedIntoId}
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="rounded-lg border border-neutral-200/60 bg-white p-3">
            <ul className="text-body-sm space-y-1.5 mb-3">
              {transaction.items.map((item) => (
                <ItemLine key={item.id} item={item} />
              ))}
              {/* Merge target: tampilkan item dari tiap pesanan yang digabung ke Tx ini,
                  dipisah divider "dari #N" supaya kasir lihat asal tiap item +
                  jumlah item rekonsiliasi ke subtotal aggregate di bawah. */}
              {mergedSources.map((source) => (
                <Fragment key={`src-${source.id}`}>
                  <li
                    className="flex items-center gap-2 pt-1.5 select-none"
                    aria-label={`Item dari transaksi #${source.id}`}
                  >
                    <span className="h-px flex-1 bg-primary-200/70" />
                    <span className="text-caption font-medium text-primary-700 shrink-0">
                      dari #{source.id}
                    </span>
                    <span className="h-px flex-1 bg-primary-200/70" />
                  </li>
                  {source.items.map((item) => (
                    <ItemLine key={item.id} item={item} />
                  ))}
                </Fragment>
              ))}
              {transaction.items.length === 0 && mergedSources.length === 0 && (
                <li className="text-caption text-neutral-500 italic">
                  Tidak ada item (sudah di-merge ke parent).
                </li>
              )}
            </ul>
            <div className="text-body-sm text-neutral-700 space-y-0.5 pt-3 border-t border-neutral-100 tabular-nums">
              <Row label="Subtotal" value={formatCurrency(displaySubtotal)} />
              {transaction.discountAmount > 0 && (
                <Row
                  label="Diskon"
                  value={`− ${formatCurrency(transaction.discountAmount)}`}
                  tone="warning"
                />
              )}
              {transaction.taxAmount > 0 && (
                <Row label="PB1 10%" value={formatCurrency(transaction.taxAmount)} />
              )}
              <div className="pt-1.5 mt-1 border-t border-neutral-100">
                <Row label="Total" value={formatCurrency(transaction.total)} bold />
              </div>
            </div>

            {/* Rincian tiap pembayaran (untuk pesanan yang dibayar dicicil). */}
            {transaction.payments.length > 0 && (
              <div className="mt-3 pt-3 border-t border-neutral-100">
                <p className="text-label text-neutral-600 mb-1.5">
                  Pembayaran ({transaction.payments.length} slice
                  {transaction.payments.length > 1 ? ' - split tender' : ''})
                </p>
                <ul className="space-y-1 text-body-sm tabular-nums">
                  {transaction.payments.map((payment, index) => (
                    <li
                      key={payment.id}
                      className="flex justify-between text-neutral-800"
                    >
                      <span className="text-neutral-700">
                        #{index + 1} · {labelForMethod(payment.method)}
                        {payment.bank && (
                          <Badge tone="neutral" size="sm" className="ml-1.5">
                            {payment.bank}
                          </Badge>
                        )}
                      </span>
                      <span className="font-medium">{formatCurrency(payment.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Satu baris item di expanded detail. Dipakai untuk item milik Tx sendiri maupun
 *  item dari Tx source yang digabung (merge target).
 *
 *  Menampilkan varian + pilihan (slot paket + preferensi). Cara lama
 *  (subOptionsSelected) dipakai sebagai cadangan untuk data transaksi lama. */
function ItemLine({ item }: { item: Transaction['items'][number] }) {
  const selections = item.selections ?? []
  const slotChoices = selections.filter((selection) => !selection.isPreference)
  const preferences = selections.filter((selection) => selection.isPreference)
  const hasSelections = selections.length > 0

  return (
    <li className="flex justify-between text-neutral-800 gap-2">
      <span className="min-w-0">
        {item.menuName}{' '}
        <span className="text-neutral-500 tabular-nums">× {item.qty}</span>
        {/* Label varian (mis. "Paha · Bakar") */}
        {item.variantLabel && (
          <span className="ml-1.5 text-caption text-primary-700">{item.variantLabel}</span>
        )}
        {/* Pilihan tiap slot paket */}
        {slotChoices.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {slotChoices.map((selection, index) => (
              <Badge key={`slot-${index}`} tone="primary" size="sm">
                {selection.groupOrSlotLabel}: {selection.chosenLabel}
              </Badge>
            ))}
          </span>
        )}
        {/* Preferensi (mis. "Suhu: Dingin") */}
        {preferences.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {preferences.map((selection, index) => (
              <Badge key={`pref-${index}`} tone="neutral" size="sm">
                {selection.groupOrSlotLabel}: {selection.chosenLabel}
              </Badge>
            ))}
          </span>
        )}
        {/* Cadangan untuk data lama: pakai subOptionsSelected kalau tidak ada pilihan baru. */}
        {!hasSelections && item.subOptionsSelected && (
          <span className="ml-1.5 text-caption text-primary-700">
            ({Object.values(item.subOptionsSelected).join(', ')})
          </span>
        )}
        {item.notes && (
          <span className="ml-1.5 text-caption text-neutral-500 italic">📝 {item.notes}</span>
        )}
      </span>
      <span className="text-neutral-900 tabular-nums shrink-0">
        {formatCurrency(item.subtotal)}
      </span>
    </li>
  )
}

function Row({
  label,
  value,
  bold,
  tone,
}: {
  label: string
  value: string
  bold?: boolean
  tone?: 'warning'
}) {
  return (
    <div className="flex justify-between">
      <span className={cn(bold && 'font-semibold')}>{label}</span>
      <span
        className={cn(
          bold && 'font-semibold text-neutral-900',
          tone === 'warning' && 'text-warning-700',
        )}
      >
        {value}
      </span>
    </div>
  )
}
