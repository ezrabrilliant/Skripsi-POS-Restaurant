// Modal Serah Terima - kasir baru "take over" shift kasir lain.
//
// Menampilkan kondisi shift yang diserahkan (pesanan yang masih berjalan + uang yang
// sudah dibayar hari ini) supaya kasir baru tidak buta, lalu input modal awal laci,
// lalu satu tombol yang menutup shift lama (handover) + membuka shift baru atas nama
// kasir ini. Otaknya di hooks/useShiftHandover.ts; komponen ini hanya menampilkan.

import { Sun, Moon } from 'lucide-react'
import type { Shift } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Dialog, Button, Input, Skeleton } from '@/design-system/primitives'
import { useShiftHandover } from '@/hooks/useShiftHandover'

export default function SerahTerimaModal({
  outgoingShift,
  onClose,
  onSuccess,
}: {
  outgoingShift: Shift
  onClose: () => void
  onSuccess: () => void
}) {
  const {
    summary,
    isLoadingSummary,
    type,
    setType,
    isTypeSelectable,
    openingCash,
    setOpeningCash,
    submitDisabled,
    isSubmitting,
    handleSubmit,
  } = useShiftHandover(outgoingShift, onSuccess)

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Serah Terima Shift"
      description={`Ambil alih dari ${outgoingShift.cashierName ?? 'kasir sebelumnya'}${
        outgoingShift.type ? ` (shift ${outgoingShift.type})` : ''
      }.`}
      size="md"
      preventOutsideClose={isSubmitting}
      footer={
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={handleSubmit}
          loading={isSubmitting}
          disabled={submitDisabled}
        >
          Tutup shift lama & buka {type === 'pagi' ? 'Pagi' : 'Malam'}
        </Button>
      }
    >
      <div className="space-y-4">
        {/* ── Ringkasan kondisi shift yang diambil alih ── */}
        {isLoadingSummary ? (
          <Skeleton className="h-40" />
        ) : (
          <div className="rounded-xl border border-neutral-200/60 bg-white p-4 space-y-3">
            <p className="text-label text-neutral-700">Kondisi shift yang diambil alih</p>

            {/* Dua angka penting berdampingan: yang sudah masuk vs yang belum dibayar. */}
            <div className="grid grid-cols-2 gap-2">
              <SummaryTile
                label="Sudah dibayar"
                value={summary.paidTotal}
                caption={`${summary.paidCount} transaksi`}
                tone="success"
              />
              <SummaryTile
                label="Belum dibayar"
                value={summary.ongoingTotal}
                caption={`${summary.ongoingOrders.length} meja berjalan`}
                tone="warning"
              />
            </div>

            {/* Rincian pesanan yang masih berjalan (kalau ada). */}
            <div className="pt-1">
              <p className="text-caption font-medium text-neutral-600 mb-1.5">
                Pesanan masih berjalan
              </p>
              {summary.ongoingOrders.length === 0 ? (
                <p className="text-body-sm text-neutral-500">
                  Tidak ada transaksi yang sedang berjalan.
                </p>
              ) : (
                <ul className="divide-y divide-neutral-100">
                  {summary.ongoingOrders.map((order, index) => (
                    <li key={index} className="flex justify-between gap-3 py-1.5">
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-neutral-800">
                          Meja {order.tableNumber}
                        </p>
                        <p className="text-caption text-neutral-500 truncate">{order.itemsLabel}</p>
                      </div>
                      <span className="text-body-sm text-neutral-800 tabular-nums shrink-0">
                        {formatCurrency(order.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Uang yang sudah diterima, dipecah per kasir (kalau ada). */}
            {summary.paidByCashier.length > 0 && (
              <div className="pt-2 border-t border-neutral-100">
                <p className="text-caption font-medium text-neutral-600 mb-1.5">
                  Uang diterima per kasir
                </p>
                <ul className="space-y-1">
                  {summary.paidByCashier.map((cashier) => (
                    <li
                      key={cashier.name}
                      className="flex justify-between text-caption text-neutral-600 tabular-nums"
                    >
                      <span>{cashier.name}</span>
                      <span>{formatCurrency(cashier.total)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* ── Shift baru milik kasir yang take over ── */}
        <div>
          <p className="text-label text-neutral-700 mb-2">Shift baru saya</p>
          <div className="grid grid-cols-2 gap-2">
            {(['pagi', 'malam'] as const).map((shiftType) => {
              const Icon = shiftType === 'pagi' ? Sun : Moon
              const active = type === shiftType
              const selectable = isTypeSelectable(shiftType)
              return (
                <button
                  key={shiftType}
                  type="button"
                  onClick={() => selectable && setType(shiftType)}
                  disabled={!selectable}
                  aria-pressed={active}
                  className={cn(
                    'min-h-[52px] flex items-center justify-center gap-2 px-3 rounded-lg border text-body-sm font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                    !selectable
                      ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed opacity-60'
                      : active
                        ? 'bg-primary-50 border-primary-500 text-primary-800 ring-1 ring-primary-500/40'
                        : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50',
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {shiftType === 'pagi' ? 'Pagi' : 'Malam'}
                </button>
              )
            })}
          </div>
        </div>

        {/* ── Modal awal laci untuk shift baru ── */}
        <Input
          label="Modal Awal Laci (Rp)"
          type="number"
          inputMode="numeric"
          value={openingCash}
          onChange={(event) => setOpeningCash(event.target.value)}
          min={0}
          step={1000}
          placeholder="125000"
          helper="Uang cash di laci saat kamu mulai shift."
        />
      </div>
    </Dialog>
  )
}

// Kotak angka ringkas: label kecil di atas, angka besar (diwarnai sesuai makna), lalu
// keterangan kecil. Latar tetap putih/netral biar tidak ramai; warna hanya di angka.
function SummaryTile({
  label,
  value,
  caption,
  tone,
}: {
  label: string
  value: number
  caption: string
  tone: 'success' | 'warning'
}) {
  return (
    <div className="rounded-lg border border-neutral-200/60 bg-neutral-50/50 p-3">
      <p className="text-caption text-neutral-500">{label}</p>
      <p
        className={cn(
          'text-headline font-semibold tabular-nums',
          tone === 'success' ? 'text-success-700' : 'text-warning-700',
        )}
      >
        {formatCurrency(value)}
      </p>
      <p className="text-caption text-neutral-500">{caption}</p>
    </div>
  )
}
