// REV 2.4 CartPanel - display cart items + order type tab + table picker (dineIn) +
// subtotal + tombol aksi yang variatif per mode.
//
// 3 mode UI (deduce dari props + state internal):
//   1. View mode (dineIn + table picked + activeOrders.length > 0 + !inputMode):
//      Tampilkan ActiveOrdersView (Pesanan #1, #2, ... read-only). Footer:
//      "Tambah Pesanan" (semua role) + "Bayar" (owner+kasir only - waiter sembunyi).
//   2. AddPesanan mode (dineIn + table picked + activeOrders.length > 0 + inputMode):
//      Tampilkan cart items dari store (input pesanan baru untuk meja yang sudah
//      punya Pesanan). Footer: "Batal" (kembali ke view) + "Submit Pesanan".
//   3. InputNew mode (takeaway atau dineIn empty table):
//      Tampilkan cart items dari store (input pesanan baru, table belum punya
//      transaksi terbuka). Footer: "Simpan" + "Bayar" (owner+kasir) atau cuma
//      "Submit Pesanan" (waiter).
//
// REV 2.10: drop hardcoded AMBIGUOUS_TEMP_MENUS Panas/Dingin quick-toggle - suhu
// sekarang dari free-preference group menu varian (via VariantPickerModal).
// CartItemRow display variantLabel + preferences chips (mis. "Suhu: Dingin") + notes.
// Touch target: qty ± pakai IconButton size=sm (44×44).
// Grid meja REV 2.4: 5 cols mobile + desktop (2 baris untuk 9 meja), h-12 md:h-14.

import { useState } from 'react'
import { Minus, Plus, Trash2, ShoppingBag, Receipt, Pencil, Inbox } from 'lucide-react'
import { useCartStore, cartSubtotal } from '@/stores/cartStore'
import { useAuthStore } from '@/stores/authStore'
import { ORDER_TYPE_LABELS, type OrderType, type CartItem, type Transaction } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Button, IconButton, Tabs, Badge, EmptyState, Input } from '@/design-system/primitives'
import ActiveOrdersView from './ActiveOrdersView'
import ActiveTakeawaysView from './ActiveTakeawaysView'
import { useStock } from '@/hooks/useStock'

const TABLE_COUNT = 9 // sesuai backend env TABLE_COUNT

interface Props {
  disabled?: boolean
  /// Input mode submit handler (create new Transaction tanpa pay).
  /// Dipakai juga sebagai "Submit Pesanan" di addPesanan mode + inputNew mode (waiter).
  onSubmit: () => void
  /// Input mode submit + langsung pay (kasir/owner di empty table atau takeaway).
  onSubmitAndPay: () => void
  isSubmitting?: boolean
  viewMode?: boolean
  /// Active orders untuk meja terpilih (dineIn). Tidak dipakai untuk takeaway.
  activeOrders?: Transaction[]
  /// Open takeaway transactions (untuk view mode takeaway).
  openTakeaways?: Transaction[]
  /// Trigger transisi view → addPesanan (inputMode=true). Dipakai oleh kedua dineIn + takeaway.
  onAddPesanan?: () => void
  /// Trigger transisi addPesanan → view (inputMode=false + clearItems).
  onCancelInput?: () => void
  /// View mode dineIn "Bayar Semua" handler (orchestrate merge + pay di POSPage).
  onPayTable?: () => void
  /// View mode takeaway per-Tx pay handler (no merge, single Tx pay).
  onPayTakeaway?: (transaction: Transaction) => void
  /// REV 2.5: per-Pesanan pay handler untuk dineIn view mode. Customer pilih
  /// bayar 1 Pesanan saja (tidak ikut Pesanan lain di meja yang sama). Backend
  /// logic identik dengan onPayTakeaway (single Tx pay tanpa merge).
  onPayOrder?: (transaction: Transaction) => void
  /// REV 2.4: hapus item dari Tx open (dineIn atau takeaway). Parent handle confirm + mutation.
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  /// REV 2.4: update qty item dari Tx open.
  onUpdateItemQty?: (transactionId: number, itemId: number, newQty: number) => void
  /// REV 2.4: update notes item dari Tx open.
  onUpdateItemNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  /// REV 2.14: ubah varian/paket item Pesanan terbuka (diteruskan ke ActiveOrdersView).
  onEditVariant?: (transactionId: number, itemId: number) => void
  /// Disable mutate buttons selama mutation berjalan.
  isDeleting?: boolean
  isUpdatingItem?: boolean
  /// REV 2.13: nomor meja yang sedang terisi (open dine-in). Untuk marker amber +
  /// titik di picker meja. undefined = tidak ada info (semua tampak kosong).
  occupiedTables?: Set<number>
}

export default function CartPanel({
  disabled,
  onSubmit,
  onSubmitAndPay,
  isSubmitting,
  viewMode = false,
  activeOrders = [],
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
  // Akses stok terpusat: cap tombol "+" pakai stock.isAtStockLimit (sudah hitung cart).
  const stock = useStock()

  const canProcessPayment = user?.role === 'owner' || user?.role === 'cashier'

  const aggregateSubtotal = activeOrders.reduce(
    (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  const takeawaysGrandTotal = openTakeaways.reduce(
    (sum, takeaway) => sum + takeaway.items.reduce((itemSum, item) => itemSum + item.subtotal, 0),
    0,
  )
  const cartSubtotalValue = cartSubtotal(items)
  const isTakeawayViewMode = viewMode && orderType === 'takeaway'
  const isDineInViewMode = viewMode && orderType === 'dineIn'
  const displayedSubtotal = isDineInViewMode
    ? aggregateSubtotal
    : isTakeawayViewMode
      ? takeawaysGrandTotal
      : cartSubtotalValue

  const itemCount = items.reduce((sum, item) => sum + item.qty, 0)
  const totalActiveItems = activeOrders.reduce((sum, order) => sum + order.items.length, 0)
  const isEmpty = items.length === 0

  // Input mode submit logic - sama untuk addPesanan dan inputNew (waiter)
  const canSubmitInput =
    !isEmpty && !disabled && !isSubmitting && (orderType === 'takeaway' || tableNumber !== null)

  // addMode = sedang input pesanan baru sementara sudah ada open Tx di context (meja yg sama / takeaway list).
  // Render: Batal + Submit (no Simpan/Bayar - bayar nanti via view mode masing-masing).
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
            { value: 'dineIn', label: ORDER_TYPE_LABELS.dineIn },
            { value: 'takeaway', label: ORDER_TYPE_LABELS.takeaway },
          ]}
          variant="segmented"
        />

        {/* Table picker - hanya dineIn. REV 2.4: 2-baris desktop, button lebih besar */}
        {orderType === 'dineIn' && (
          <div className="mt-3">
            <p className="text-label text-neutral-600 mb-1.5">Pilih meja</p>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: TABLE_COUNT }, (_, index) => index + 1).map((candidateTable) => {
                const selected = tableNumber === candidateTable
                const occupied = occupiedTables?.has(candidateTable) ?? false
                return (
                  <button
                    key={candidateTable}
                    onClick={() => setTableNumber(candidateTable)}
                    aria-pressed={selected}
                    aria-label={occupied ? `Meja ${candidateTable} (terisi)` : `Meja ${candidateTable}`}
                    className={cn(
                      'relative h-12 md:h-14 rounded-lg font-semibold text-body tabular-nums transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                      selected
                        ? 'bg-primary-600 text-white shadow-sm'
                        : occupied
                          ? 'bg-warning-50 text-warning-800 ring-1 ring-warning-200 hover:bg-warning-100'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 active:bg-neutral-300',
                    )}
                  >
                    {candidateTable}
                    {occupied && !selected && (
                      <span
                        className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-warning-500"
                        aria-hidden
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Middle section - view mode (active orders) vs input mode (cart items) */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {isDineInViewMode ? (
          activeOrders.length > 0 ? (
            <ActiveOrdersView
              orders={activeOrders}
              onDeleteItem={onDeleteItem}
              onUpdateQty={onUpdateItemQty}
              onUpdateNotes={onUpdateItemNotes}
              onPayOrder={onPayOrder}
              canPay={canProcessPayment}
              isDeleting={isDeleting}
              isUpdating={isUpdatingItem}
              isSubmitting={isSubmitting}
              onEditVariant={onEditVariant}
            />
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
            onDeleteItem={onDeleteItem}
            onUpdateQty={onUpdateItemQty}
            onUpdateNotes={onUpdateItemNotes}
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
          items.map((item) => {
            // Cap "+": matiin kalau nambah 1 unit lagi nembus stok target mana pun.
            const atStockLimit = stock.isAtStockLimit(item.stockUsage)
            // Bagian (SKU) dari item ini yang stoknya keburu habis (dipesan > stok
            // ada) -> baris ditandai merah biar user hapus manual.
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
          // View mode dineIn: Tambah Pesanan (semua role) + Bayar (owner+kasir).
          // Bayar = orchestrate merge (kalau multi-Tx) + pay parent.
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: canProcessPayment ? '1fr 1fr' : '1fr' }}
          >
            <Button
              variant="outline"
              size="md"
              fullWidth
              onClick={onAddPesanan}
              leftIcon={<ShoppingBag className="w-4 h-4" />}
            >
              Tambah Pesanan
            </Button>
            {canProcessPayment && (
              <Button
                variant="primary"
                size="md"
                fullWidth
                disabled={activeOrders.length === 0 || disabled}
                loading={isSubmitting}
                onClick={onPayTable}
                leftIcon={<Receipt className="w-4 h-4" />}
              >
                Bayar
              </Button>
            )}
          </div>
        ) : isTakeawayViewMode ? (
          // View mode takeaway: cuma "Tambah Pesanan Baru" - Bayar dilakukan per-Tx
          // via tombol di kartu ActiveTakeawaysView (tidak di-merge antar Tx).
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
          // AddPesanan mode: Batal + Submit Pesanan (no Bayar - kasir bayar dari view mode)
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
          // InputNew mode (empty table / takeaway) untuk owner+kasir: Simpan + Bayar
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
          // InputNew mode untuk waiter: cuma Submit (no Bayar - payment kasir-only)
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
  /// boolean buat set disable/tidak nya button
  disableIncrement?: boolean
  /// Teks kecil di sebelah kontrol qty saat di batas stok (mis. "Stok maks 3").
  limitHint?: string
  /// Nama SKU di item ini yang stoknya keburu habis (dipesan > stok ada).
  /// Kalau ada isinya, baris ditandai merah.
  shortageNames?: string[]
}) {
  const [editingNotes, setEditingNotes] = useState(false)
  // REV 2.10: pilihan paket (legacy subOptionsSelected) + paketChoices baru, gabung jadi chips.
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
          {/* REV 2.10: varian label */}
          {item.variantLabel && (
            <p className="text-caption text-primary-700 font-medium">{item.variantLabel}</p>
          )}
          <p className="text-caption text-neutral-500 tabular-nums">
            {formatCurrency(item.price)} × {item.qty}
          </p>
          {/* REV 2.10: chips paketChoices + free-preference + legacy subOptions */}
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
