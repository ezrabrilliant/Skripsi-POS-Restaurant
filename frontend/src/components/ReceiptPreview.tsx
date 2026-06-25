// Tampilan struk di layar (muncul setelah pembayaran sukses). Memakai sumber data yang
// SAMA dengan struk PDF (buildReceiptRows) supaya yang di layar persis seperti yang dicetak.
import { buildReceiptRows, type ReceiptOptions } from '@/lib/receipt'
import type { Transaction } from '@/types'
import { cn } from '@/lib/utils'

const CHARS = 30 // selaras dengan receipt.ts (lebar baris pemisah)

export default function ReceiptPreview({
  tx,
  options,
  className,
}: {
  tx: Transaction
  options: ReceiptOptions
  className?: string
}) {
  const rows = buildReceiptRows(tx, options)
  return (
    <div
      className={cn(
        'mx-auto w-full max-w-[300px] rounded-lg border border-neutral-200 bg-white',
        'px-4 py-3 font-mono text-[12px] leading-[1.5] text-neutral-900 shadow-sm',
        className,
      )}
      role="document"
      aria-label={`Struk transaksi #${tx.id}`}
    >
      {rows.map((row, index) => {
        if (row.type === 'sep') {
          return (
            <div key={index} className="my-1 select-none text-neutral-400 overflow-hidden whitespace-nowrap">
              {row.char.repeat(CHARS)}
            </div>
          )
        }
        if (row.type === 'center') {
          return (
            <div
              key={index}
              className={cn('text-center', row.bold && 'font-bold text-[14px]')}
            >
              {row.text}
            </div>
          )
        }
        if (row.type === 'left') {
          return (
            <div key={index} className="whitespace-pre-wrap break-words">
              {row.text}
            </div>
          )
        }
        // row.type === 'lr' — TOTAL & Kembali ditandai bold di buildReceiptRows (sumber tunggal).
        return (
          <div
            key={index}
            className={cn(
              'flex items-baseline justify-between gap-3 tabular-nums',
              row.bold && 'font-bold text-[14px]',
            )}
          >
            <span className="min-w-0 break-words">{row.label}</span>
            <span className="whitespace-nowrap">{row.value}</span>
          </div>
        )
      })}
    </div>
  )
}
