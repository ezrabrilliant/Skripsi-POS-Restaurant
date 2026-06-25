// Halaman Stok — khusus Stok Porsi. Bisa diakses semua peran (lihat + opname +
// tandai habis terbuka untuk semua).
// Halaman ini tipis: cuma judul + ringkasan; isinya diserahkan ke PortionStockTab.
// Angka ringkasan diambil dari hook useStockData (cache-nya dipakai bareng tab di
// bawah, jadi tidak ada permintaan ganda).

import { PageHeader } from '@/design-system/primitives'
import PortionStockTab from '@/components/stock/PortionStockTab'
import { useStockData } from '@/features/stock/useStockData'

export default function StockPage() {
  const { portionStocks, lowCount, isLoading } = useStockData()
  const subtitle = isLoading
    ? undefined
    : `${portionStocks.length} stok porsi · ${lowCount} rendah`

  return (
    <div className="h-full flex flex-col">
      <PageHeader title="Stok" subtitle={subtitle} />

      <div className="flex-1 min-h-0 overflow-y-auto">
        <PortionStockTab />
      </div>
    </div>
  )
}
