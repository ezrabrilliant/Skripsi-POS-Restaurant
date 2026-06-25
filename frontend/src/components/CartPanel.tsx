// CartPanel — keranjang / panel pesanan di sisi kanan halaman Kasir.
//
// Tugasnya MENAMPILKAN isi pesanan + tombol aksi. Tampilannya berubah-ubah tergantung
// keadaan (3 mode):
//   1. Mode "lihat"  : meja sudah punya pesanan & tidak sedang mengetik.
//      Tampilkan daftar pesanan (read-only). Tombol: "Tambah Pesanan" + "Bayar".
//   2. Mode "tambah" : meja sudah punya pesanan, tapi sedang mengetik pesanan baru.
//      Tampilkan isi keranjang. Tombol: "Batal" + "Submit Pesanan".
//   3. Mode "baru"   : bungkus, atau meja masih kosong.
//      Tampilkan isi keranjang. Tombol: "Simpan" + "Bayar" (atau cuma "Submit"
//      untuk waiter, karena pembayaran hanya boleh kasir/owner).
//
// Catatan: panel ini hanya menampilkan; aksi tombol diteruskan ke halaman (PosPage).
// Tiap baris item ada di komponen kecil CartItemRow di bagian bawah file.

import { useState } from 'react'
import { Minus, Plus, Trash2, ShoppingBag, Receipt, Pencil, Inbox, Link2, Unlink, X, CreditCard } from 'lucide-react'
import { useCartStore, cartSubtotal } from '@/stores/cartStore'
import { useAuthStore } from '@/stores/authStore'
import { ORDER_TYPE_LABELS, type OrderType, type CartItem, type Transaction } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Button, IconButton, Tabs, Badge, EmptyState, Input } from '@/design-system/primitives'
import ActiveOrdersView from './ActiveOrdersView'
import ActiveTakeawaysView from './ActiveTakeawaysView'
import WaitingListPanel from './waiting/WaitingListPanel'
import { useStock } from '@/hooks/useStock'
import { isPartiallyPaid } from '@/lib/tableStatus'

const TABLE_COUNT = 9 // sesuai backend env TABLE_COUNT
// Himpunan kosong stabil sebagai default saat prop set meja tidak diberikan
// (dibuat sekali, supaya tidak bikin Set baru tiap render).
const EMPTY_TABLE_SET: Set<number> = new Set()

interface Props {
  disabled?: boolean
  /// Simpan pesanan baru tanpa langsung bayar. Dipakai juga sebagai "Submit Pesanan".
  onSubmit: () => void
  /// Simpan pesanan lalu langsung buka jendela Pembayaran (kasir/owner).
  onSubmitAndPay: () => void
  isSubmitting?: boolean
  viewMode?: boolean
  /// Pesanan yang sedang berjalan di meja terpilih (makan di tempat). Dipakai untuk
  /// hitungan "meja terisi", bukan untuk daftar yang ditampilkan (lihat tableOrders).
  activeOrders?: Transaction[]
  /// Daftar pesanan meja yang DITAMPILKAN: berdiri-sendiri + pesanan se-meja yang digabung
  /// untuk satu pembayaran, sudah menyatu + terurut (Pesanan #1, #2). Kalau tidak diisi,
  /// jatuh ke activeOrders (mis. tampilan mobile yang belum mengirim ini).
  tableOrders?: Transaction[]
  /// Meja dibayar sebagian di level MEJA (tagihan gabungan se-meja) -> badge "Dibayar
  /// sebagian" tampil di header Meja, bukan di salah satu Pesanan.
  tableLevelPartiallyPaid?: boolean
  /// Pesanan bungkus yang masih berjalan.
  openTakeaways?: Transaction[]
  /// Pindah dari mode lihat ke mode tambah (mulai mengetik pesanan baru).
  onAddPesanan?: () => void
  /// Batal mengetik: balik ke mode lihat + kosongkan keranjang.
  onCancelInput?: () => void
  /// "Bayar (Semua)" untuk satu meja (makan di tempat).
  onPayTable?: () => void
  /// Bayar satu pesanan bungkus.
  onPayTakeaway?: (transaction: Transaction) => void
  /// Bayar satu pesanan saja di meja (tanpa ikut pesanan lain di meja yang sama).
  onPayOrder?: (transaction: Transaction) => void
  /// Hapus satu item dari pesanan yang sedang berjalan (halaman yang konfirmasi + simpan).
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  /// Ubah jumlah satu item pesanan yang sedang berjalan.
  onUpdateItemQty?: (transactionId: number, itemId: number, newQty: number) => void
  /// Ubah catatan satu item pesanan yang sedang berjalan.
  onUpdateItemNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  /// Ganti varian/paket satu item pesanan yang sedang berjalan.
  onEditVariant?: (transactionId: number, itemId: number) => void
  /// Matikan tombol-tombol selama proses berjalan.
  isDeleting?: boolean
  isUpdatingItem?: boolean
  /// Nomor meja yang sedang terisi -> ditandai kuning + titik di pemilih meja.
  occupiedTables?: Set<number>
  /// Nomor meja yang baru dibayar sebagian -> ditandai MERAH supaya tidak terlupakan.
  partialPaidTables?: Set<number>
  /// Nomor meja yang semua pesanannya sudah digabung ke meja lain -> MERAH + ikon rantai.
  mergedAwayTables?: Set<number>
  /// Nomor meja TUJUAN gabungan (menerima pesanan meja lain) -> tetap ORANYE + ikon rantai.
  mergedTargetTables?: Set<number>
  /// Meja terpilih sedang "sudah digabung" -> tampilkan read-only + tombol bayar ke meja tujuan.
  isMergedAway?: boolean
  /// Pesanan (read-only) milik meja yang sudah digabung.
  mergedAwayOrders?: Transaction[]
  /// Nomor meja tujuan tempat pesanan digabung (untuk teks + label tombol Bayar).
  mergedTargetTableNumber?: number | null
  /// Pindah ke meja tujuan untuk membayar tagihan gabungan.
  onPayMerged?: () => void
  /// Pesanan dari meja lain yang sudah digabung KE meja terpilih, dikelompokkan per meja.
  /// Ditampilkan read-only di bawah pesanan meja ini. Kosong = tidak ada gabungan masuk.
  mergedInGroups?: { tableNumber: number; orders: Transaction[] }[]
  /// Lepas semua pesanan satu meja dari gabungan (tombol unlink per meja).
  onUnmergeTable?: (orders: Transaction[]) => void
  /// Matikan tombol unlink selama proses lepas gabungan.
  isUnmerging?: boolean
}

export default function CartPanel({
  disabled,
  onSubmit,
  onSubmitAndPay,
  isSubmitting,
  viewMode = false,
  activeOrders = [],
  tableOrders,
  tableLevelPartiallyPaid = false,
  openTakeaways = [],
  onAddPesanan,
  onCancelInput,
  onPayTable,
  onPayTakeaway,
  onPayOrder,
  onDeleteItem,
  onUpdateItemQty,
  onUpdateItemNotes,
  onEditVariant,
  isDeleting,
  isUpdatingItem,
  occupiedTables,
  partialPaidTables,
  mergedAwayTables,
  mergedTargetTables,
  isMergedAway = false,
  mergedAwayOrders = [],
  mergedTargetTableNumber = null,
  onPayMerged,
  mergedInGroups = [],
  onUnmergeTable,
  isUnmerging,
}: Props) {
  const {
    items,
    orderType,
    tableNumber,
    setOrderType,
    setTableNumber,
    updateQty,
    removeItem,
    updateNotes,
  } = useCartStore()
  const { user } = useAuthStore()
  // Penghubung stok: untuk mematikan tombol "+" kalau menambah 1 lagi melewati stok.
  const stock = useStock()

  // Hanya owner & kasir yang boleh memproses pembayaran.
  const canProcessPayment = user?.role === 'owner' || user?.role === 'cashier'
  // Mengubah (jumlah/catatan/varian) ATAU menghapus pesanan yang SUDAH dipesan hanya
  // boleh owner & waiter. Kasir cuma boleh mencatat pesanan baru + memproses pembayaran;
  // begitu pesanan masuk, dia tidak bisa lagi mengutak-atik isinya (tombol "Ubah" pun
  // tidak muncul untuk kasir).
  const canModifyOrders = user?.role === 'owner' || user?.role === 'waiter'
  // Meja yang sudah dibayar sebagian DIKUNCI: tidak boleh tambah/ubah pesanan, hanya
  // lanjut bayar sampai lunas. Pakai isPartiallyPaid (lib/tableStatus) sebagai satu
  // sumber kebenaran, bukan menghitung ulang "ada pembayaran" di sini.
  const tablePartiallyPaid = activeOrders.some(isPartiallyPaid)

  // Daftar pesanan meja yang ditampilkan: pakai tableOrders (sudah menyatu + terurut) kalau
  // dikirim; kalau tidak (mis. tampilan mobile), jatuh ke activeOrders. Penomoran Pesanan
  // #1, #2 mengikuti urutan daftar ini.
  const displayedOrders = tableOrders ?? activeOrders

  const aggregateSubtotal = displayedOrders.reduce(
    (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  const takeawaysGrandTotal = openTakeaways.reduce(
    (sum, takeaway) => sum + takeaway.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  const mergedAwaySubtotal = mergedAwayOrders.reduce(
    (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  // Gabungan masuk dari meja lain (ke meja tujuan yang sedang dilihat).
  const mergedInOrders = mergedInGroups.flatMap((group) => group.orders)
  const hasMergedIn = mergedInOrders.length > 0
  const mergedInSubtotal = mergedInOrders.reduce(
    (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  const cartSubtotalValue = cartSubtotal(items)
  const isTakeawayViewMode = viewMode && orderType === 'takeaway'
  const isDineInViewMode = viewMode && orderType === 'dineIn'
  const displayedSubtotal = isDineInViewMode
    ? aggregateSubtotal + mergedInSubtotal
    : isTakeawayViewMode
      ? takeawaysGrandTotal
      : cartSubtotalValue

  const itemCount = items.reduce((sum, item) => sum + item.qty, 0)
  const totalActiveItems =
    displayedOrders.reduce((sum, order) => sum + order.items.length, 0) +
    mergedInOrders.reduce((sum, order) => sum + order.items.length, 0)
  const isEmpty = items.length === 0

  // Boleh submit kalau keranjang ada isi, tidak sedang sibuk, dan (bungkus / meja sudah dipilih).
  const canSubmitInput =
    !isEmpty && !disabled && !isSubmitting && (orderType === 'takeaway' || tableNumber !== null)

  // Mode "tambah": sedang mengetik pesanan baru padahal meja / daftar bungkus sudah punya
  // pesanan terbuka. Tombolnya cuma Batal + Submit (bayarnya nanti lewat mode lihat).
  const isAddPesananMode =
    !viewMode &&
    ((orderType === 'dineIn' && activeOrders.length > 0) ||
      (orderType === 'takeaway' && openTakeaways.length > 0))

  return (
    <aside className="bg-white w-full h-full flex flex-col md:border-l border-neutral-200">
      {/* Header */}
      <div className="px-4 pt-3 pb-3 border-b border-neutral-100">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-semibold text-neutral-900 flex items-center gap-2 text-title">
            <ShoppingBag className="w-4 h-4 text-primary-600" />
            Pesanan
            {isDineInViewMode && totalActiveItems > 0 && (
              <Badge tone="primary" size="sm">{totalActiveItems} item</Badge>
            )}
            {isTakeawayViewMode && openTakeaways.length > 0 && (
              <Badge tone="primary" size="sm">{openTakeaways.length} pesanan</Badge>
            )}
            {!viewMode && itemCount > 0 && (
              <Badge tone="primary" size="sm">{itemCount} item</Badge>
            )}
          </h3>
        </div>

        {/* Order type tabs */}
        <Tabs
          value={orderType}
          onValueChange={(value) => setOrderType(value as OrderType)}
          items={[
            {
              value: 'dineIn',
              label: ORDER_TYPE_LABELS.dineIn,
            },
            {
              value: 'takeaway',
              label: ORDER_TYPE_LABELS.takeaway,
            },
          ]}
          variant="segmented"
        />

        {/* Pemilih meja - hanya untuk makan di tempat. */}
        {orderType === 'dineIn' && (
          <div className="mt-3">
            {/* Tiap kotak meja punya DUA penanda yang beda artinya:
                  - WARNA latar = soal UANG: kuning (terisi, belum bayar) / merah (sudah ada
                    pembayaran) / hijau (sedang dipilih) / abu (kosong).
                  - IKON pojok  = soal GABUNG: rantai oranye (meja TUJUAN, menerima gabungan) /
                    rantai merah (meja SUMBER, sudah dikosongkan) / kartu merah (dibayar
                    sebagian) / titik kuning (terisi biasa) / ✕ (sedang dipilih).
                Nilai partialPaid/occupied/mergedAway/mergedTarget di bawah datang dari
                deriveTableStatus (lib/tableStatus.ts). Legenda lengkap: docs ALUR-CART-PEMBAYARAN §4. */}
            <p className="text-label text-neutral-600 mb-1.5">Pilih meja</p>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: TABLE_COUNT }, (_, index) => index + 1).map((candidateTable) => {
                const selected = tableNumber === candidateTable
                // Cek "dibayar sebagian" lebih dulu supaya warna MERAH menang atas kuning.
                const partialPaid = partialPaidTables?.has(candidateTable) ?? false
                const occupied = occupiedTables?.has(candidateTable) ?? false
                // Meja yang semua pesanannya sudah digabung ke meja lain -> MERAH + ikon rantai.
                const mergedAway = mergedAwayTables?.has(candidateTable) ?? false
                // Meja TUJUAN gabungan (menerima pesanan meja lain) -> tetap oranye + rantai oranye.
                const mergedTarget = mergedTargetTables?.has(candidateTable) ?? false
                const ariaLabel = mergedAway
                  ? `Meja ${candidateTable} (digabung ke meja lain)`
                  : partialPaid
                    ? `Meja ${candidateTable} (bayar sebagian)`
                    : mergedTarget
                      ? `Meja ${candidateTable} (gabungan, terisi)`
                      : occupied
                        ? `Meja ${candidateTable} (terisi)`
                        : `Meja ${candidateTable}`
                return (
                  <button
                    key={candidateTable}
                    // Tap meja yang sama lagi → lepas pilihan (kembali ke "belum pilih meja").
                    // Dulu tidak ada cara melepas, kasir terpaksa logout untuk keluar.
                    onClick={() => setTableNumber(selected ? null : candidateTable)}
                    aria-pressed={selected}
                    aria-label={selected ? `Lepas pilihan Meja ${candidateTable}` : ariaLabel}
                    className={cn(
                      'relative h-12 md:h-14 rounded-lg font-semibold text-body tabular-nums transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                      selected
                        ? 'bg-primary-600 text-white shadow-sm'
                        : partialPaid
                          ? 'bg-danger-50 text-danger-700 ring-1 ring-danger-300 hover:bg-danger-100'
                          : occupied
                            ? 'bg-warning-50 text-warning-800 ring-1 ring-warning-200 hover:bg-warning-100'
                            : mergedAway
                              ? 'bg-danger-50 text-danger-700 ring-1 ring-danger-300 hover:bg-danger-100'
                              : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 active:bg-neutral-300',
                    )}
                  >
                    {candidateTable}
                    {/* Meja terpilih: ikon ✕ kecil sebagai isyarat "tap lagi untuk melepas". */}
                    {selected && (
                      <span className="absolute top-1 right-1 text-white/90" aria-hidden>
                        <X className="w-3 h-3" />
                      </span>
                    )}
                    {/* Meja sumber gabungan (dikosongkan): ikon rantai MERAH. */}
                    {!selected && mergedAway && (
                      <span className="absolute top-1 right-1 text-danger-600" aria-hidden>
                        <Link2 className="w-3 h-3" />
                      </span>
                    )}
                    {/* Meja tujuan gabungan (masih aktif, dibayar di sini): ikon rantai ORANYE. */}
                    {!selected && !mergedAway && mergedTarget && (
                      <span className="absolute top-1 right-1 text-warning-600" aria-hidden>
                        <Link2 className="w-3 h-3" />
                      </span>
                    )}
                    {/* Dibayar sebagian: ikon struk MERAH (lebih jelas "sudah ada pembayaran"
                        daripada sekadar titik). Terisi tapi belum dibayar: cukup titik kuning. */}
                    {!selected && !mergedAway && !mergedTarget && partialPaid && (
                      <span className="absolute top-1 right-1 text-danger-600" aria-hidden>
                        <CreditCard className="w-3 h-3" />
                      </span>
                    )}
                    {!selected && !mergedAway && !mergedTarget && !partialPaid && occupied && (
                      <span
                        className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-warning-500"
                        aria-hidden
                      />
                    )}
                  </button>
                )
              })}
            </div>

            {/* Daftar tunggu meja (opsional): rekomendasi antrian saat meja kosong +
                tombol pembuka laci. Hanya untuk makan di tempat. */}
            <WaitingListPanel
              totalTables={TABLE_COUNT}
              occupiedTables={occupiedTables ?? EMPTY_TABLE_SET}
              partialPaidTables={partialPaidTables ?? EMPTY_TABLE_SET}
              mergedAwayTables={mergedAwayTables ?? EMPTY_TABLE_SET}
              onSelectTable={setTableNumber}
            />
          </div>
        )}
      </div>

      {/* Middle section - view mode (active orders) vs input mode (cart items) */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {isMergedAway ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-danger-200 bg-danger-50/60 p-3">
              <p className="text-body-sm font-medium text-danger-800 inline-flex items-center gap-1.5">
                <Link2 className="w-4 h-4" />
                Pesanan digabung dengan Meja {mergedTargetTableNumber ?? 'lain'}
              </p>
              <p className="text-caption text-danger-700 mt-1">
                Lepas pesanan atau lakukan pembayaran di Meja {mergedTargetTableNumber ?? 'lain'}.
              </p>
            </div>
            <ActiveOrdersView orders={mergedAwayOrders} />
          </div>
        ) : isDineInViewMode ? (
          activeOrders.length > 0 ? (
            <>
              {hasMergedIn ? (
              // Meja ini menerima gabungan dari meja LAIN (beda nomor): pesanan dikelompokkan
              // per meja. Pesanan meja ini sendiri tetap bisa diedit; pesanan dari meja lain
              // read-only (dikelola di mejanya, atau dilepas). Bayar lewat tombol di bawah.
              <div className="space-y-3">
                <div className="space-y-2">
                  <p className="text-label text-neutral-600 inline-flex items-center gap-2 flex-wrap">
                    Meja {tableNumber} · pesanan meja ini
                    {tableLevelPartiallyPaid && (
                      <Badge tone="warning" size="sm">
                        Dibayar sebagian
                      </Badge>
                    )}
                  </p>
                  <ActiveOrdersView
                    orders={displayedOrders}
                    tableLabel={tableNumber ?? undefined}
                    onDeleteItem={canModifyOrders ? onDeleteItem : undefined}
                    onUpdateQty={canModifyOrders ? onUpdateItemQty : undefined}
                    onUpdateNotes={canModifyOrders ? onUpdateItemNotes : undefined}
                    onEditVariant={canModifyOrders ? onEditVariant : undefined}
                    isDeleting={isDeleting}
                    isUpdating={isUpdatingItem}
                  />
                </div>
                {mergedInGroups.map((group) => (
                  <div key={group.tableNumber} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-label text-primary-700 inline-flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5" />
                        Digabung dari Meja {group.tableNumber}
                      </p>
                      {canProcessPayment && onUnmergeTable && (
                        <button
                          type="button"
                          onClick={() => onUnmergeTable(group.orders)}
                          disabled={isUnmerging}
                          aria-label={`Lepas Meja ${group.tableNumber} dari gabungan`}
                          title={`Lepas Meja ${group.tableNumber} dari gabungan`}
                          className={cn(
                            'h-8 w-8 inline-flex items-center justify-center rounded-md text-neutral-500 transition-colors',
                            'hover:bg-warning-50 hover:text-warning-700 active:bg-warning-100',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning-500/40',
                            'disabled:opacity-40 disabled:cursor-not-allowed',
                          )}
                        >
                          <Unlink className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <ActiveOrdersView orders={group.orders} tableLabel={group.tableNumber} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {/* Saat dibayar sebagian di level MEJA (tagihan gabungan se-meja), penanda
                    "Dibayar sebagian" ditaruh di header Meja — bukan di satu Pesanan —
                    karena yang dibayar sebagian adalah seluruh meja. */}
                {tableLevelPartiallyPaid && (
                  <p className="text-label text-neutral-600 inline-flex items-center gap-2 flex-wrap">
                    Meja {tableNumber}
                    <Badge tone="warning" size="sm">
                      Dibayar sebagian
                    </Badge>
                  </p>
                )}
                <ActiveOrdersView
                  orders={displayedOrders}
                  onDeleteItem={canModifyOrders ? onDeleteItem : undefined}
                  onUpdateQty={canModifyOrders ? onUpdateItemQty : undefined}
                  onUpdateNotes={canModifyOrders ? onUpdateItemNotes : undefined}
                  onPayOrder={onPayOrder}
                  canPay={canProcessPayment}
                  isDeleting={isDeleting}
                  isUpdating={isUpdatingItem}
                  isSubmitting={isSubmitting}
                  onEditVariant={canModifyOrders ? onEditVariant : undefined}
                />
              </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={<Inbox />}
              title="Tidak ada pesanan aktif"
              description="Belum ada Pesanan terbuka di meja ini."
              compact
            />
          )
        ) : isTakeawayViewMode ? (
          <ActiveTakeawaysView
            takeaways={openTakeaways}
            onPay={onPayTakeaway}
            canPay={canProcessPayment}
            isSubmitting={isSubmitting}
            onDeleteItem={canModifyOrders ? onDeleteItem : undefined}
            onUpdateQty={canModifyOrders ? onUpdateItemQty : undefined}
            onUpdateNotes={canModifyOrders ? onUpdateItemNotes : undefined}
            isDeleting={isDeleting}
            isUpdating={isUpdatingItem}
          />
        ) : isEmpty ? (
          <EmptyState
            icon={<Inbox />}
            title="Belum ada pesanan"
            description={
              isAddPesananMode
                ? orderType === 'takeaway'
                  ? 'Pilih menu untuk pesanan takeaway baru.'
                  : 'Pilih menu untuk Pesanan baru di meja ini.'
                : 'Pilih menu untuk mulai menambah pesanan.'
            }
            compact
          />
        ) : (
          // items.map (:479). Per item, CartPanel manggil useStock lagi (sama seperti MenuGrid) untuk dua hal:
          
          // const atStockLimit = stock.isAtStockLimit(item.stockUsage)   // matikan tombol "+"
          // const shortage     = stock.shortageNames(item.stockUsage)    // baris merah kalau over
          // Ini pemakaian langsung dari layer 1: item.stockUsage (daftar SKU yang kamu sudah paham) → dicek ke reserve. Lalu dilempar ke CartItemRow.

          // CartItemRow (:679) yang menggambar tiap baris:

          // Nama menu + variantLabel (mis. "Paha · Bakar") + price × qty + subtotal.
          // Chip dari tiga sumber pilihan (:728-749): subOptionsSelected, paketChoices (mis. "Lauk: Ayam"), dan preferences (mis. "Suhu: Panas"). Di sinilah hasil VariantPickerModal kelihatan.
          // Catatan (notes) yang bisa diedit inline.
          // Tombol +/− (decrement/increment) dan hapus.
          items.map((item) => {
            // Matikan tombol "+" kalau menambah 1 lagi melewati stok.
            const atStockLimit = stock.isAtStockLimit(item.stockUsage)
            // Bahan dari item ini yang stoknya keburu habis (dipesan lebih banyak dari yang
            // ada) -> baris ditandai merah supaya kasir hapus/kurangi manual.
            const shortage = stock.shortageNames(item.stockUsage)

            return (
              <CartItemRow
                key={item.id}
                item={item}
                onIncrement={() => updateQty(item.id, item.qty + 1)}
                onDecrement={() => updateQty(item.id, item.qty - 1)}
                onRemove={() => removeItem(item.id)}
                onUpdateNotes={(notes) => updateNotes(item.id, notes)}
                disableIncrement={atStockLimit}
                shortageNames={shortage}
              />
            )
          })
        )}

      </div>

      {/* Footer - subtotal + actions per mode */}
      <div className="border-t border-neutral-100 px-4 py-3 space-y-2.5 pb-safe">
        {isMergedAway ? (
          <>
            <div className="flex items-baseline justify-between">
              <span className="text-body-sm text-neutral-600">Subtotal</span>
              <span className="text-title font-semibold text-neutral-900 tabular-nums">
                {formatCurrency(mergedAwaySubtotal)}
              </span>
            </div>
            {canProcessPayment && (
              <Button
                variant="primary"
                size="md"
                fullWidth
                disabled={disabled}
                loading={isSubmitting}
                onClick={onPayMerged}
                className="text-white"
                leftIcon={<Receipt className="w-4 h-4" />}
              >
                Bayar di Meja {mergedTargetTableNumber ?? 'tujuan'}
              </Button>
            )}
            <p className="text-caption text-neutral-500 text-center">
              Tagihan gabungan dibayar di meja tujuan.
            </p>
          </>
        ) : (
          <>
        {isTakeawayViewMode ? (
          <p className="text-caption text-neutral-500">
            Bayar per pesanan via tombol di kartu di atas. Total semua: {' '}
            <span className="font-medium text-neutral-700 tabular-nums">
              {formatCurrency(takeawaysGrandTotal)}
            </span>
          </p>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="text-body-sm text-neutral-600">Subtotal</span>
              <span className="text-title font-semibold text-neutral-900 tabular-nums">
                {formatCurrency(displayedSubtotal)}
              </span>
            </div>
            <p className="text-caption text-neutral-500">PB1 10% dihitung saat pembayaran.</p>
          </>
        )}

        {isDineInViewMode ? (
          // Mode lihat (makan di tempat): tombol "Tambah Pesanan" + "Bayar".
          // Kasir hanya menangani pembayaran, jadi "Tambah Pesanan" tidak muncul untuknya.
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: !tablePartiallyPaid && canProcessPayment ? '1fr 1fr' : '1fr' }}
          >
            {!tablePartiallyPaid && (
              <Button
                variant="outline"
                size="md"
                fullWidth
                onClick={onAddPesanan}
                leftIcon={<ShoppingBag className="w-4 h-4" />}
              >
                Tambah Pesanan
              </Button>
            )}
            {canProcessPayment && (
              //tombol Bayar cuma muncul kalau ada pesanan aktif di meja ini. Kalau tidak, kasir
              // harus pilih menu dulu untuk bikin pesanan baru, baru bisa bayar.
              <div>
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  disabled={activeOrders.length === 0 || disabled}
                  loading={isSubmitting}
                  onClick={onPayTable}
                  className={cn("text-white")}
                  leftIcon={<Receipt className="w-4 h-4" />}
                >
                  Bayar
                </Button>
              </div>
            )}
          </div>
        ) : isTakeawayViewMode ? (
          // Mode lihat (bungkus): cuma "Tambah Pesanan Baru". Bayarnya per pesanan lewat
          // tombol di tiap kartu.
          <Button
            variant="outline"
            size="md"
            fullWidth
            onClick={onAddPesanan}
            leftIcon={<ShoppingBag className="w-4 h-4" />}
          >
            Tambah Pesanan Baru
          </Button>
        ) : isAddPesananMode ? (
          // Mode tambah: Batal + Submit Pesanan (bayarnya nanti dari mode lihat).
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="md"
              fullWidth
              onClick={onCancelInput}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              disabled={!canSubmitInput}
              loading={isSubmitting}
              onClick={onSubmit}
              leftIcon={<ShoppingBag className="w-4 h-4" />}
            >
              Submit Pesanan
            </Button>
          </div>
        ) : canProcessPayment ? (
          // Mode baru (meja kosong / bungkus) untuk owner & kasir: Simpan + Bayar.
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="md"
              fullWidth
              disabled={!canSubmitInput}
              loading={isSubmitting}
              onClick={onSubmit}
              leftIcon={<ShoppingBag className="w-4 h-4" />}
            >
              Simpan
            </Button>
            
            <Button
              variant="primary"
              size="md"
              fullWidth
              disabled={!canSubmitInput}
              loading={isSubmitting}
              onClick={onSubmitAndPay}
              leftIcon={<Receipt className="w-4 h-4" />}
            >
              Bayar
            </Button>
          </div>
        ) : (
          // Mode baru untuk waiter: cuma Submit (pembayaran hanya kasir/owner).
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={!canSubmitInput}
            loading={isSubmitting}
            onClick={onSubmit}
            leftIcon={<ShoppingBag className="w-4 h-4" />}
          >
            Submit Pesanan
          </Button>
        )}

        {!viewMode &&
          orderType === 'dineIn' &&
          tableNumber === null &&
          !isEmpty && (
            <p className="text-caption text-warning-700 text-center">Pilih nomor meja dulu.</p>
          )}
          </>
        )}
      </div>
    </aside>
  )
}

function CartItemRow({
  item,
  onIncrement,
  onDecrement,
  onRemove,
  onUpdateNotes,
  disableIncrement,
  limitHint,
  shortageNames = [],
}: {
  item: CartItem
  onIncrement: () => void
  onDecrement: () => void
  onRemove: () => void
  onUpdateNotes: (notes: string) => void
  /// true = matikan tombol "+".
  disableIncrement?: boolean
  /// Teks kecil di sebelah tombol jumlah saat sudah mentok stok (mis. "Stok maks 3").
  limitHint?: string
  /// Nama bahan di item ini yang stoknya keburu habis. Kalau ada, baris ditandai merah.
  shortageNames?: string[]
}) {
  const [editingNotes, setEditingNotes] = useState(false)
  // Pilihan paket -> ditampilkan sebagai chip kecil (mis. "Lauk: Ayam").
  const paketChoiceChips = item.paketChoices
    ? Object.entries(item.paketChoices).map(([slot, choice]) => `${slot}: ${choice.chosenLabel}`)
    : []
  // Ada bagian item ini yang stoknya keburu habis? -> tandai baris merah.
  const hasShortage = shortageNames.length > 0

  return (
    <div
      className={cn(
        'rounded-lg p-3 border',
        hasShortage
          ? 'bg-danger-50 border-danger-300'
          : 'bg-neutral-50/80 border-neutral-200/50',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-medium text-neutral-900 line-clamp-2">{item.menuName}</p>
          {/* Label varian (mis. "Paha · Bakar") */}
          {item.variantLabel && (
            <p className="text-caption text-primary-700 font-medium">{item.variantLabel}</p>
          )}
          <p className="text-caption text-neutral-500 tabular-nums">
            {formatCurrency(item.price)} × {item.qty}
          </p>
          {/* Chip pilihan paket + preferensi (mis. suhu) */}
          {(item.subOptionsSelected ||
            paketChoiceChips.length > 0 ||
            (item.preferences && item.preferences.length > 0)) && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {item.subOptionsSelected &&
                Object.entries(item.subOptionsSelected).map(([optionLabel, optionValue]) => (
                  <Badge key={`so-${optionLabel}`} tone="primary" variant="soft" size="sm">
                    {optionValue}
                  </Badge>
                ))}
              {paketChoiceChips.map((chip) => (
                <Badge key={`pc-${chip}`} tone="primary" variant="soft" size="sm">
                  {chip}
                </Badge>
              ))}
              {item.preferences?.map((preference) => (
                <Badge key={`pref-${preference.groupLabel}`} tone="info" variant="soft" size="sm">
                  {preference.groupLabel}: {preference.chosenLabel}
                </Badge>
              ))}
            </div>
          )}
          {item.notes && !editingNotes && (
            <p className="text-caption text-neutral-600 mt-1.5 italic line-clamp-2">📝 {item.notes}</p>
          )}
          {editingNotes ? (
            <Input
              autoFocus
              defaultValue={item.notes ?? ''}
              onBlur={(event) => {
                onUpdateNotes(event.target.value)
                setEditingNotes(false)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  onUpdateNotes((event.target as HTMLInputElement).value)
                  setEditingNotes(false)
                }
                if (event.key === 'Escape') {
                  setEditingNotes(false)
                }
              }}
              placeholder="Catatan (mis. kurang manis, pedas level 2)"
              containerClassName="mt-2"
            />
          ) : (
            <button
              onClick={() => setEditingNotes(true)}
              className="text-caption text-neutral-500 hover:text-neutral-800 mt-1.5 inline-flex items-center gap-1"
            >
              <Pencil className="w-3 h-3" />
              {item.notes ? 'Ubah catatan' : 'Tambah catatan'}
            </button>
          )}
        </div>
        <p className="text-body-sm font-semibold text-neutral-900 whitespace-nowrap tabular-nums">
          {formatCurrency(item.subtotal)}
        </p>
      </div>
      {hasShortage && (
        <p className="text-caption text-danger-700 font-medium mt-2">
          ⚠ Stok habis: {shortageNames.join(', ')}.
        </p>
      )}
      <div className="flex items-center justify-between mt-2.5">
        <div className="flex items-center gap-1">
          <IconButton
            label="Kurangi"
            icon={<Minus />}
            variant="outline"
            size="sm"
            onClick={onDecrement}
            disabled={item.qty <= 1}
          />
          <span className="min-w-[2.25rem] text-center text-body font-semibold tabular-nums">
            {item.qty}
          </span>

          <IconButton
            label="Tambah"
            icon={<Plus />}
            variant="outline"
            size="sm"
            onClick={onIncrement}
            disabled={disableIncrement}
          />
          {limitHint && (
            <span className="text-caption text-warning-600 ml-2">{limitHint}</span>
          )}
        </div>
        <IconButton
          label="Hapus item"
          icon={<Trash2 />}
          variant="ghost"
          size="sm"
          onClick={onRemove}
          className="text-danger-600 hover:bg-danger-50"
        />
      </div>
    </div>
  )
}
