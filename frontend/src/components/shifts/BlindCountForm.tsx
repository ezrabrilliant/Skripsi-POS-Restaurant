// Form "hitung uang fisik" saat tutup kasir. Kasir mengisi jumlah uang nyata per metode
// (tunai, QRIS, dst), layar menghitung selisihnya terhadap catatan sistem, lalu disetor.
// Dipindah dari SettlementPage supaya bisa dipakai di dalam modal tutup kasir.
//
// Catatan tunai: ekspektasi tunai = penjualan tunai + modal awal, jadi laci dianggap pas
// kalau isinya sama dengan itu (bukan cuma penjualan).

import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Calculator } from 'lucide-react'
import { settlementService, type CreateSettlementPayload } from '@/services/settlementService'
import type { SettlementPreview } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { settlementExpected, clampCount, MAX_SETTLEMENT_COUNT } from '@/lib/settlementMath'
import { Button, Badge, Checkbox } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import { useAuthStore } from '@/stores/authStore'

export default function BlindCountForm({
  preview,
  onSuccess,
}: {
  preview: SettlementPreview
  // Dipanggil setelah setoran berhasil disubmit (mis. untuk menutup modal).
  onSuccess?: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuthStore()
  const isOwner = user?.role === 'owner'
  // Jumlah uang fisik yang diketik kasir, per kode metode pembayaran.
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [countsInitialized, setCountsInitialized] = useState(false)
  // Owner tidak menghitung uang fisik seperti kasir → auto-isi (= ekspektasi) default nyala.
  // Owner tetap bisa matikan & ketik manual kalau memang mau menghitung.
  const [useSystemAsActual, setUseSystemAsActual] = useState(isOwner)

  // Siapkan kolom isian (mulai 0) dari metode yang muncul di catatan sistem. Sekali saja.
  useEffect(() => {
    if (!countsInitialized && preview.system.length > 0) {
      const initialCounts: Record<string, number> = {}
      for (const method of preview.system) {
        initialCounts[method.paymentMethodCode] = 0
      }
      setCounts(initialCounts)
      setCountsInitialized(true)
    }
  }, [preview.system, countsInitialized])

  // Centang "Auto-isi dari sistem": isi Fisik = Ekspektasi tiap metode (untuk tunai sudah
  // termasuk modal awal), jadi selisihnya 0. Berguna kalau kasir yakin uangnya pas.
  useEffect(() => {
    if (useSystemAsActual) {
      const nextCounts: Record<string, number> = {}
      for (const method of preview.system) {
        nextCounts[method.paymentMethodCode] = settlementExpected(
          method.paymentMethodCode,
          method.total,
          preview.openingCashTotal,
        )
      }
      setCounts(nextCounts)
    }
  }, [useSystemAsActual, preview.system, preview.openingCashTotal])

  const submit = useMutation({
    mutationFn: (payload: CreateSettlementPayload) => settlementService.create(payload),
    onSuccess: () => {
      toast.success('Settlement berhasil disubmit')
      queryClient.invalidateQueries({ queryKey: ['settlements'] })
      queryClient.invalidateQueries({ queryKey: ['settlement'] })
      onSuccess?.()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleSubmit = () => {
    submit.mutate({
      date: preview.date,
      counts,
    })
  }

  const totalActual = preview.system.reduce(
    (sum, method) => sum + (counts[method.paymentMethodCode] ?? 0),
    0,
  )
  const totalExpected = preview.system.reduce(
    (sum, method) => sum + settlementExpected(method.paymentMethodCode, method.total, preview.openingCashTotal),
    0,
  )
  const totalVariance = totalActual - totalExpected
  const hasAnyCount = preview.system.some((method) => (counts[method.paymentMethodCode] ?? 0) > 0)

  return (
    <div className="space-y-3">
      {/* Ringkasan shift di atas form */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/60">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-10 h-10 bg-primary-50 text-primary-700 rounded-lg flex items-center justify-center">
            <Calculator className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-title font-semibold text-neutral-900">
              Shift {preview.shiftType}
            </h2>
            <p className="text-caption text-neutral-500">
              {preview.date} · {preview.cashierName}
            </p>
            <p className="text-caption text-neutral-500">
              Modal awal hari ini: {formatCurrency(preview.openingCashTotal)}
            </p>
          </div>
        </div>
        <div className="bg-primary-50/50 border border-primary-100 rounded-lg p-3">
          <p className="text-caption text-neutral-600">Total sistem</p>
          <p className="text-headline font-semibold text-primary-800 tabular-nums">
            {formatCurrency(preview.totalSystem)}
          </p>
        </div>
      </div>

      {/* Form hitung fisik */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200/60 space-y-3">
        {preview.system.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-body-sm text-neutral-600">
              Belum ada transaksi paid di shift ini. Settlement tetap bisa disubmit
              dengan total Rp 0.
            </p>
          </div>
        ) : (
          <>
            <div className="bg-neutral-50 p-3 rounded-lg">
              <Checkbox
                label={<span className="font-medium">Auto-isi dari sistem</span>}
                description="Otomatis isi sama dengan total sistem (anggap uang pas)."
                checked={useSystemAsActual}
                onCheckedChange={setUseSystemAsActual}
              />
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2 text-label text-neutral-500 px-1">
                <span className="col-span-4">Metode</span>
                <span className="col-span-4 text-right">Ekspektasi</span>
                <span className="col-span-4 text-right">Fisik</span>
              </div>
              {preview.system.map((method) => {
                const expectedValue = settlementExpected(
                  method.paymentMethodCode,
                  method.total,
                  preview.openingCashTotal,
                )
                const isCash = method.paymentMethodCode === 'cash'
                const actualValue = counts[method.paymentMethodCode] ?? 0
                const difference = actualValue - expectedValue
                return (
                  <div
                    key={method.paymentMethodCode}
                    className="grid grid-cols-12 gap-2 items-center py-1.5 border-b border-neutral-100 last:border-0"
                  >
                    <span className="col-span-4 text-body-sm font-medium text-neutral-800 flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: method.colorHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{method.methodLabel}</span>
                    </span>
                    <span className="col-span-4 text-right text-body-sm text-neutral-600 tabular-nums">
                      {formatCurrency(expectedValue)}
                      {isCash && preview.openingCashTotal > 0 && (
                        <span className="block text-caption text-neutral-400">
                          {formatCurrency(method.total)} jual + {formatCurrency(preview.openingCashTotal)} modal
                        </span>
                      )}
                    </span>
                    <input
                      type="number"
                      value={counts[method.paymentMethodCode] || ''}
                      onChange={(event) =>
                        setCounts((previousCounts) => ({
                          ...previousCounts,
                          [method.paymentMethodCode]: clampCount(Number(event.target.value)),
                        }))
                      }
                      min={0}
                      max={MAX_SETTLEMENT_COUNT}
                      step={1000}
                      disabled={useSystemAsActual}
                      placeholder="0"
                      className={cn(
                        'col-span-4 px-2 py-2 border border-neutral-300 rounded-md text-right text-body-sm tabular-nums',
                        'focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500',
                        'disabled:bg-neutral-50 disabled:cursor-not-allowed',
                        difference !== 0 &&
                          actualValue > 0 &&
                          (difference > 0 ? 'border-primary-300' : 'border-danger-300'),
                      )}
                    />
                  </div>
                )
              })}
            </div>

            {/* Selisih total langsung (live) saat kasir mengetik */}
            {hasAnyCount && (
              <div
                className={cn(
                  'mt-3 p-3 rounded-lg flex items-center justify-between',
                  totalVariance === 0 && 'bg-success-50 text-success-800',
                  totalVariance > 0 && 'bg-primary-50 text-primary-800',
                  totalVariance < 0 && 'bg-danger-50 text-danger-800',
                )}
              >
                <span className="text-body-sm font-medium">Selisih total</span>
                <span className="text-body font-semibold tabular-nums">
                  {totalVariance >= 0 ? '+' : ''}
                  {formatCurrency(totalVariance)}
                </span>
              </div>
            )}

            {preview.bankBreakdown.length > 0 && (
              <div className="mt-3 pt-3 border-t border-neutral-100">
                <p className="text-label text-neutral-600 mb-2">Breakdown per Bank</p>
                <ul className="space-y-1">
                  {preview.bankBreakdown.map((bank, index) => (
                    <li
                      key={index}
                      className="flex justify-between text-body-sm text-neutral-700 tabular-nums"
                    >
                      <span>
                        <Badge tone="info" variant="soft" size="sm">
                          {bank.method.toUpperCase()}
                        </Badge>
                        <span className="ml-2 font-medium">{bank.bank}</span>
                      </span>
                      <span>{formatCurrency(bank.total)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={handleSubmit}
          loading={submit.isPending}
        >
          Submit Settlement
        </Button>
      </div>
    </div>
  )
}
