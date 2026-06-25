// Halaman Status Meja. Menampilkan 9 meja sebagai kotak dengan statusnya.
// Status meja TIDAK disimpan di database — selalu DIHITUNG dari daftar pesanan
// yang masih berjalan hari ini, pakai mesin yang SAMA dengan picker meja di POS
// (lib/tableStatus.ts → deriveTableStatus). Jadi warna & penanda di halaman ini
// tidak akan pernah beda dengan yang tampil di POS.
//
// Warna kotak:
//   hijau  = kosong
//   kuning = terisi (ada pesanan berjalan, belum ada pembayaran)
//   merah  = sudah dibayar sebagian, ATAU mejanya sudah digabung ke meja lain
// Penanda gabung meja (ikon rantai):
//   "Digabung ke Meja X" (merah)  = meja SUMBER, semua pesanannya sudah pindah ke Meja X
//   "Gabungan" (kuning)           = meja TUJUAN, sedang menampung pesanan meja lain
//
// Klik badan meja → buka halaman POS meja itu (input pesanan / lihat yang ada).
// Menu ⋮ di pojok (pintasan "Buka POS") hanya terlihat oleh pemilik & kasir.
// Catatan: penggabungan meja DILAKUKAN lewat jendela Pembayaran di POS, bukan di
// sini. Halaman ini cuma MENAMPILKAN status (read-only).

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Users,
  ShoppingBag,
  Clock,
  MoreVertical,
  ExternalLink,
  Link2,
} from 'lucide-react'
import { transactionService } from '@/services/transactionService'
import { useAuthStore } from '@/stores/authStore'
import { formatCurrency, formatTime, cn } from '@/lib/utils'
import {
  Skeleton,
  Badge,
  DropdownMenu,
  Page,
  type DropdownItem,
} from '@/design-system/primitives'
import { deriveTableStatus } from '@/lib/tableStatus'

const TABLES = [
  { number: 1, capacity: 6 },
  { number: 2, capacity: 6 },
  { number: 3, capacity: 4 },
  { number: 4, capacity: 4 },
  { number: 5, capacity: 4 },
  { number: 6, capacity: 4 },
  { number: 7, capacity: 4 },
  { number: 8, capacity: 4 },
  { number: 9, capacity: 4 },
]

export default function TablesPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const today = new Date().toISOString().substring(0, 10)

  // Hanya pemilik & kasir yang melihat menu ⋮ di meja terisi.
  const canCombine = user?.role === 'owner' || user?.role === 'cashier'

  const { data: openTransactions = [], isLoading } = useQuery({
    queryKey: ['transactions', 'open-today'],
    queryFn: () =>
      transactionService.list({
        status: 'open',
        orderType: 'dineIn',
        date: today,
      }),
  })

  // Hitung status SEMUA meja dengan mesin yang sama dipakai picker meja di POS.
  // activeOrders & selectedTableNumber dikosongkan: halaman ini tidak memilih meja,
  // cuma menampilkan ringkasan. Yang dipakai di sini hanya keempat "daftar nomor meja":
  //   occupiedTableNumbers     = meja terisi (punya pesanan berdiri sendiri)
  //   partialPaidTableNumbers  = meja yang sudah ada pembayaran sebagian
  //   mergedAwayTableNumbers   = meja sumber (semua pesanannya sudah pindah ke meja lain)
  //   mergedTargetTableNumbers = meja tujuan (menampung pesanan meja lain)
  const {
    occupiedTableNumbers,
    partialPaidTableNumbers,
    mergedAwayTableNumbers,
    mergedTargetTableNumbers,
  } = deriveTableStatus({
    openDineInToday: openTransactions,
    activeOrders: [],
    selectedTableNumber: null,
  })

  // Meja dianggap "ada transaksi" kalau terisi ATAU jadi sumber gabungan (mejanya
  // sudah dikosongkan tapi pesanannya masih berjalan di meja lain). Dua daftar ini
  // tidak pernah tumpang-tindih, jadi aman digabung untuk dihitung.
  const occupiedCount = new Set([...occupiedTableNumbers, ...mergedAwayTableNumbers]).size
  const emptyCount = TABLES.length - occupiedCount

  return (
    <Page
      title="Status Meja"
      subtitle={
        <>
          {TABLES.length} meja ·{' '}
          <span className="text-warning-700 font-medium">{occupiedCount} terisi</span> ·{' '}
          <span className="text-success-700 font-medium">{emptyCount} kosong</span>
        </>
      }
    >
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {TABLES.map((table) => {
              const occupied = occupiedTableNumbers.has(table.number)
              const partialPaid = partialPaidTableNumbers.has(table.number)
              const mergedAway = mergedAwayTableNumbers.has(table.number)
              const mergedTarget = mergedTargetTableNumbers.has(table.number)
              const hasAnyOrder = occupied || mergedAway

              // Pesanan wakil untuk isi kartu (nominal, jumlah item, jam mulai):
              // - meja sumber gabungan → pesanannya yang sudah pindah (mergedIntoId terisi)
              // - meja lain → pesanan berdiri sendiri terbaru (mergedIntoId kosong)
              const representativeOrder = mergedAway
                ? openTransactions.find(
                    (order) =>
                      order.tableNumber === table.number && order.mergedIntoId !== null,
                  )
                : openTransactions
                    .filter(
                      (order) =>
                        order.tableNumber === table.number && order.mergedIntoId === null,
                    )
                    .sort((orderA, orderB) =>
                      orderB.createdAt.localeCompare(orderA.createdAt),
                    )[0]

              // Meja sumber: cari nomor meja TUJUAN tempat pesanannya digabung,
              // untuk teks "Digabung ke Meja X".
              const mergeTargetTableNumber =
                mergedAway && representativeOrder
                  ? openTransactions.find(
                      (order) => order.id === representativeOrder.mergedIntoId,
                    )?.tableNumber ?? null
                  : null

              const showDropdown = hasAnyOrder && canCombine

              const dropdownItems: DropdownItem[] = [
                {
                  label: 'Buka POS',
                  icon: <ExternalLink />,
                  onSelect: () => navigate(`/pos/${table.number}`),
                },
              ]

              return (
                <div key={table.number} className="relative">
                  <button
                    onClick={() => navigate(`/pos/${table.number}`)}
                    className={cn(
                      'w-full h-full min-h-[8.5rem] p-4 rounded-xl text-left border-2 transition-all duration-fast active:scale-[0.98]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 focus-visible:ring-offset-1',
                      // Urutan warna sama dengan picker POS: bayar sebagian (merah) menang
                      // atas terisi (kuning); meja sumber gabungan juga merah; sisanya hijau.
                      partialPaid
                        ? 'bg-danger-50 border-danger-300 hover:bg-danger-100 hover:border-danger-400'
                        : occupied
                          ? 'bg-warning-50 border-warning-300 hover:bg-warning-100 hover:border-warning-400'
                          : mergedAway
                            ? 'bg-danger-50 border-danger-300 hover:bg-danger-100 hover:border-danger-400'
                            : 'bg-white border-success-200 hover:bg-success-50 hover:border-success-300',
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-display font-semibold text-neutral-900 tabular-nums">
                        {table.number}
                      </span>
                      {/* Kosong / terisi non-canCombine: Badge kapasitas di pojok.
                          Terisi + canCombine: pojok diisi DropdownMenu (lihat di luar button). */}
                      {!showDropdown && (
                        <Badge tone="neutral" variant="outline" size="sm">
                          <Users className="w-3 h-3" />
                          {table.capacity}
                        </Badge>
                      )}
                      {/* Spacer 36px (sama dengan ⋮ button) supaya layout tidak shift saat dropdown overlay. */}
                      {showDropdown && <div className="w-9 h-9" aria-hidden />}
                    </div>
                    {hasAnyOrder && representativeOrder ? (
                      <div className="space-y-1">
                        {mergedAway ? (
                          <Badge tone="danger" size="sm">
                            <Link2 className="w-3 h-3" />
                            Digabung ke Meja {mergeTargetTableNumber ?? 'lain'}
                          </Badge>
                        ) : partialPaid ? (
                          <Badge tone="danger" size="sm">
                            <ShoppingBag className="w-3 h-3" />
                            Bayar sebagian
                          </Badge>
                        ) : (
                          <Badge tone="warning" size="sm">
                            <ShoppingBag className="w-3 h-3" />
                            Terisi
                          </Badge>
                        )}
                        {/* Meja tujuan gabungan: penanda kecil bahwa ia menampung pesanan meja lain. */}
                        {mergedTarget && !mergedAway && (
                          <div>
                            <Badge tone="warning" variant="outline" size="sm">
                              <Link2 className="w-3 h-3" />
                              Gabungan
                            </Badge>
                          </div>
                        )}
                        <p className="text-body font-semibold text-neutral-900 tabular-nums">
                          {formatCurrency(representativeOrder.subtotal)}
                        </p>
                        <p className="text-caption text-neutral-600 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Sejak {formatTime(representativeOrder.createdAt)} ·{' '}
                          {representativeOrder.items.length} item
                        </p>
                      </div>
                    ) : (
                      <p className="text-caption text-success-700 font-medium">
                        Kosong · Tap untuk input order
                      </p>
                    )}
                  </button>

                  {/* Menu ⋮ di pojok — hanya untuk meja terisi & user yang boleh menggabung. */}
                  {showDropdown && (
                    <div className="absolute top-2 right-2 z-10">
                      <DropdownMenu
                        align="end"
                        trigger={
                          <button
                            type="button"
                            aria-label={`Aksi Meja ${table.number}`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-md bg-white/80 text-neutral-600 hover:bg-white hover:text-neutral-900 backdrop-blur-sm border border-warning-200/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        }
                        items={dropdownItems}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

    </Page>
  )
}
