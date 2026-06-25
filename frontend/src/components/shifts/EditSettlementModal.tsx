// Modal "Edit Setoran" untuk owner. Dibuka dari tombol Edit di halaman Tutup Kasir.
// Owner mengoreksi hasil hitung uang FISIK (counted) per metode, mis. kalau selisih
// tampil −590k padahal ternyata salah hitung. Sisi sistem (penjualan) tidak diubah.
// Setelah disimpan, setoran otomatis berstatus "direview" oleh owner (lihat backend).
//
// Tampilannya meniru BlindCountForm supaya konsisten: kolom Ekspektasi (kunci) vs Fisik
// (bisa diketik, sudah terisi nilai lama) + selisih total yang ikut berubah saat diketik.

import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { settlementService } from '@/services/settlementService'
import type { Settlement } from '@/types'
import { formatCurrency, formatDate, cn } from '@/lib/utils'
import { clampCount, MAX_SETTLEMENT_COUNT } from '@/lib/settlementMath'
import { Dialog, Button } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'

export default function EditSettlementModal({
  settlement,
  onClose,
}: {
  // null = modal tertutup. Setoran yang sedang diedit saat tidak null.
  settlement: Settlement | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  // Uang fisik per kode metode yang sedang diedit owner.
  const [counts, setCounts] = useState<Record<string, number>>({})

  // Isi awal kolom Fisik dari nilai counted yang tersimpan, tiap kali modal dibuka.
  useEffect(() => {
    if (settlement) {
      const initialCounts: Record<string, number> = {}
      for (const methodCount of settlement.methodCounts) {
        initialCounts[methodCount.paymentMethodCode] = methodCount.counted
      }
      setCounts(initialCounts)
    }
  }, [settlement])

  const updateMutation = useMutation({
    mutationFn: (payload: { id: number; counts: Record<string, number> }) =>
      settlementService.update(payload.id, payload.counts),
    onSuccess: () => {
      toast.success('Setoran diperbarui')
      queryClient.invalidateQueries({ queryKey: ['settlements'] })
      queryClient.invalidateQueries({ queryKey: ['settlement'] })
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // Selisih total live (ikut berubah saat owner mengetik).
  const totalExpected = settlement
    ? settlement.methodCounts.reduce((sum, methodCount) => sum + methodCount.expected, 0)
    : 0
  const totalCounted = settlement
    ? settlement.methodCounts.reduce(
        (sum, methodCount) => sum + (counts[methodCount.paymentMethodCode] ?? 0),
        0,
      )
    : 0
  const totalVariance = totalCounted - totalExpected

  return (
    <Dialog
      open={settlement !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
      title="Edit Setoran"
      description="Koreksi hasil hitung uang fisik. Penjualan menurut sistem tidak berubah."
      size="lg"
      footer={
        settlement && (
          <>
            <Button variant="outline" size="md" onClick={onClose}>
              Batal
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => updateMutation.mutate({ id: settlement.id, counts })}
              loading={updateMutation.isPending}
            >
              Simpan Perubahan
            </Button>
          </>
        )
      }
    >
      {settlement && (
        <div className="space-y-3">
          <div>
            <p className="text-title font-semibold text-neutral-900">
              {formatDate(settlement.date)}
            </p>
            <p className="text-caption text-neutral-500">
              {settlement.cashierName} · Modal awal{' '}
              {formatCurrency(settlement.openingCashTotal)}
            </p>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 text-label text-neutral-500 px-1">
              <span className="col-span-4">Metode</span>
              <span className="col-span-4 text-right">Ekspektasi</span>
              <span className="col-span-4 text-right">Fisik</span>
            </div>
            {settlement.methodCounts.map((methodCount) => {
              const expectedValue = methodCount.expected
              const isCash = methodCount.paymentMethodCode === 'cash'
              const actualValue = counts[methodCount.paymentMethodCode] ?? 0
              const difference = actualValue - expectedValue
              return (
                <div
                  key={methodCount.paymentMethodCode}
                  className="grid grid-cols-12 gap-2 items-center py-1.5 border-b border-neutral-100 last:border-0"
                >
                  <span className="col-span-4 text-body-sm font-medium text-neutral-800 flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full flex-shrink-0"
                      style={{ backgroundColor: methodCount.colorHex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{methodCount.methodLabel}</span>
                  </span>
                  <span className="col-span-4 text-right text-body-sm text-neutral-600 tabular-nums">
                    {formatCurrency(expectedValue)}
                    {isCash && settlement.openingCashTotal > 0 && (
                      <span className="block text-caption text-neutral-400">
                        {formatCurrency(methodCount.system)} jual +{' '}
                        {formatCurrency(settlement.openingCashTotal)} modal
                      </span>
                    )}
                  </span>
                  <input
                    type="number"
                    value={counts[methodCount.paymentMethodCode] || ''}
                    onChange={(event) =>
                      setCounts((previousCounts) => ({
                        ...previousCounts,
                        [methodCount.paymentMethodCode]: clampCount(Number(event.target.value)),
                      }))
                    }
                    min={0}
                    max={MAX_SETTLEMENT_COUNT}
                    step={1000}
                    placeholder="0"
                    className={cn(
                      'col-span-4 px-2 py-2 border border-neutral-300 rounded-md text-right text-body-sm tabular-nums',
                      'focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500',
                      difference !== 0 &&
                        actualValue > 0 &&
                        (difference > 0 ? 'border-primary-300' : 'border-danger-300'),
                    )}
                  />
                </div>
              )
            })}
          </div>

          {/* Selisih total langsung saat owner mengetik */}
          <div
            className={cn(
              'mt-1 p-3 rounded-lg flex items-center justify-between',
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

        </div>
      )}
    </Dialog>
  )
}
