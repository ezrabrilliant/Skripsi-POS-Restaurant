// Rincian satu setoran tutup kasir: tabel per metode (Ekspektasi / Fisik / Selisih)
// + pecahan per bank di bawahnya. Dikeluarkan terpisah supaya dipakai DUA tempat dengan
// tampilan yang sama persis:
//   1. Baris riwayat yang dibuka (accordion) di halaman Tutup Kasir.
//   2. Mode "sudah disetor hari ini" di dalam modal tutup kasir.
// Jadi yang dilihat kasir saat baru selesai tutup kasir = yang dilihat nanti di riwayat.

import type { Settlement } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Badge } from '@/design-system/primitives'

export default function SettlementDetail({ settlement }: { settlement: Settlement }) {
  const totalDifference = settlement.totalVariance

  return (
    <div className="space-y-4">
      {/* Tabel per metode pembayaran */}
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm tabular-nums">
          <thead>
            <tr className="text-label text-neutral-500 border-b border-neutral-200">
              <th className="text-left py-2">Metode</th>
              <th className="text-right py-2">Ekspektasi</th>
              <th className="text-right py-2">Fisik</th>
              <th className="text-right py-2">Selisih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {settlement.methodCounts.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-neutral-500">
                  Tidak ada metode pembayaran tercatat.
                </td>
              </tr>
            )}
            {settlement.methodCounts.map((methodCount) => {
              const expectedValue = methodCount.expected
              const countedValue = methodCount.counted
              const difference = methodCount.variance
              const isCash = methodCount.paymentMethodCode === 'cash'
              const cashModal = settlement.openingCashTotal
              return (
                <tr key={methodCount.paymentMethodCode}>
                  <td className="py-2 font-medium text-neutral-800">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: methodCount.colorHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{methodCount.methodLabel}</span>
                    </span>
                  </td>
                  <td className="py-2 text-right text-neutral-600">
                    {formatCurrency(expectedValue)}
                    {isCash && cashModal > 0 && (
                      <span className="block text-caption text-neutral-400">
                        {formatCurrency(methodCount.system)} jual + {formatCurrency(cashModal)} modal
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right text-neutral-900 font-medium">
                    {formatCurrency(countedValue)}
                  </td>
                  <td
                    className={cn(
                      'py-2 text-right font-medium',
                      difference === 0 && 'text-neutral-400',
                      difference > 0 && 'text-primary-700',
                      difference < 0 && 'text-danger-700',
                    )}
                  >
                    {difference > 0 ? '+' : ''}
                    {formatCurrency(difference)}
                  </td>
                </tr>
              )
            })}
            <tr className="bg-neutral-50 font-semibold border-t-2 border-neutral-300">
              <td className="py-2.5 text-neutral-900">TOTAL</td>
              <td className="py-2.5 text-right text-neutral-700">
                {formatCurrency(settlement.totalExpected)}
              </td>
              <td className="py-2.5 text-right text-neutral-900">
                {formatCurrency(settlement.totalCounted)}
              </td>
              <td
                className={cn(
                  'py-2.5 text-right',
                  totalDifference === 0 && 'text-success-700',
                  totalDifference > 0 && 'text-primary-700',
                  totalDifference < 0 && 'text-danger-700',
                )}
              >
                {totalDifference > 0 ? '+' : ''}
                {formatCurrency(totalDifference)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Pecahan per bank (kalau ada transaksi non-tunai dengan bank) */}
      {settlement.bankBreakdown.length > 0 && (
        <div>
          <p className="text-label text-neutral-600 mb-2">Breakdown per Bank</p>
          <ul className="divide-y divide-neutral-100">
            {settlement.bankBreakdown.map((bank, index) => (
              <li
                key={index}
                className="flex justify-between text-body-sm text-neutral-700 py-2 tabular-nums"
              >
                <span>
                  <Badge tone="info" variant="soft" size="sm">
                    {bank.method.toUpperCase()}
                  </Badge>
                  <span className="ml-2 font-medium text-neutral-900">{bank.bank}</span>
                </span>
                <span>{formatCurrency(bank.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Siapa yang sudah me-review (kalau ada) */}
      {settlement.reviewerName && (
        <p className="text-caption text-neutral-500">
          Direview oleh {settlement.reviewerName} pada {settlement.reviewedAt}
        </p>
      )}
    </div>
  )
}
