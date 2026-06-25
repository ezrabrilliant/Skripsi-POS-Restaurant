// ActiveOrdersView — tampilan daftar pesanan yang sedang berjalan di satu meja.
//
// Tiap pesanan digambar sebagai satu kelompok: header (Pesanan #N · jam) + daftar
// itemnya. Muncul di CartPanel saat mode "lihat" (makan di tempat, meja dipilih, ada
// pesanannya).
//
// Default read-only. Item baru bisa diubah/dihapus kalau halaman mengirim handler-nya
// (lewat tombol "Ubah" per pesanan) DAN pesanan itu belum dibayar.

import { useState } from 'react'
import { ClipboardList, Trash2, Minus, Plus, Pencil, Check, Receipt, Replace } from 'lucide-react'
import type { Transaction, TransactionItem } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { isPerOrderPayLocked } from '@/lib/tableStatus'
import { Badge, Button, IconButton, Input } from '@/design-system/primitives'

interface Props {
  orders: Transaction[]
  /// Hapus item dari pesanan. Halaman yang konfirmasi + simpan ke server.
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  /// Ubah jumlah item.
  onUpdateQty?: (transactionId: number, itemId: number, newQty: number) => void
  /// Ubah catatan item.
  onUpdateNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  /// Ganti varian/paket item (halaman membuka jendela varian yang sudah terisi).
  onEditVariant?: (transactionId: number, itemId: number) => void
  /// Bayar satu pesanan ini saja (mis. pelanggan A bayar Pesanan #1, B bayar #2).
  /// Hanya muncul kalau handler-nya ada + boleh bayar.
  onPayOrder?: (transaction: Transaction) => void
  /// Apakah pengguna boleh memproses pembayaran (owner + kasir). Waiter false -> tombol disembunyikan.
  canPay?: boolean
  /// Matikan tombol selama proses berjalan.
  isDeleting?: boolean
  isUpdating?: boolean
  /// Matikan tombol Bayar per pesanan saat sedang ada proses.
  isSubmitting?: boolean
  /// Kalau diisi, label pesanan jadi "#<meja>.<urutan>" (mis. #8.1, #8.2) - dipakai di
  /// tampilan gabungan banyak meja supaya jelas pesanan milik meja mana. Kalau kosong,
  /// tetap "#<urutan>" (tampilan satu meja).
  tableLabel?: number
}

const TIME_FMT = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export default function ActiveOrdersView({
  orders,
  onDeleteItem,
  onUpdateQty,
  onUpdateNotes,
  onEditVariant,
  onPayOrder,
  canPay,
  isDeleting,
  isUpdating,
  isSubmitting,
  tableLabel,
}: Props) {
  return (
    <div className="space-y-3">
      {orders.map((order, orderIndex) => (
        <PesananGroup
          key={order.id}
          order={order}
          index={orderIndex + 1}
          tableLabel={tableLabel}
          // Induk-gabungan = pesanan ini menampung pesanan lain (se-meja) yang digabung ke
          // dia untuk satu pembayaran. Kalau ya, badge "Dibayar sebagian" pindah ke header
          // Meja (di CartPanel), jadi di sini badge per-pesanan disembunyikan.
          isCombinedParent={orders.some((other) => other.mergedIntoId === order.id)}
          onDeleteItem={onDeleteItem}
          onUpdateQty={onUpdateQty}
          onUpdateNotes={onUpdateNotes}
          onEditVariant={onEditVariant}
          onPayOrder={onPayOrder}
          canPay={canPay}
          payLocked={isPerOrderPayLocked(order, orders)}
          isDeleting={isDeleting}
          isUpdating={isUpdating}
          isSubmitting={isSubmitting}
        />
      ))}
    </div>
  )
}

function PesananGroup({
  order,
  index,
  tableLabel,
  isCombinedParent,
  onDeleteItem,
  onUpdateQty,
  onUpdateNotes,
  onEditVariant,
  onPayOrder,
  canPay,
  payLocked,
  isDeleting,
  isUpdating,
  isSubmitting,
}: {
  order: Transaction
  index: number
  tableLabel?: number
  /// Pesanan ini menampung pesanan lain se-meja yang digabung (induk tagihan gabungan).
  /// Saat true, badge "Dibayar sebagian" tidak ditampilkan di sini (sudah di header Meja).
  isCombinedParent?: boolean
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  onUpdateQty?: (transactionId: number, itemId: number, newQty: number) => void
  onUpdateNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  onEditVariant?: (transactionId: number, itemId: number) => void
  onPayOrder?: (transaction: Transaction) => void
  canPay?: boolean
  /// Pesanan LAIN terkunci begitu satu pesanan di meja sudah dicicil. Tombol
  /// "Bayar Pesanan ini saja" dimatikan + diberi alasan.
  payLocked?: boolean
  isDeleting?: boolean
  isUpdating?: boolean
  isSubmitting?: boolean
}) {
  const time = TIME_FMT.format(new Date(order.createdAt))
  const orderSubtotal = order.items.reduce((sum, item) => sum + item.subtotal, 0)
  const [editing, setEditing] = useState(false)
  // Pesanan-anak gabungan = sudah digabung ke pesanan lain (tagihannya ikut induk).
  const isMergedChild = order.mergedIntoId !== null
  // Pesanan yang sudah ada pembayaran ATAU sudah jadi anak gabungan TERKUNCI: tak boleh
  // edit/hapus/ubah item (isi tagihan tak boleh berubah setelah uang masuk / setelah
  // digabung - server juga menolaknya).
  const isLocked = order.payments.length > 0 || isMergedChild
  // Bisa diedit kalau handler-nya tersedia (dikirim halaman) DAN belum terkunci.
  const canEdit = !isLocked && !!(onDeleteItem || onUpdateQty || onUpdateNotes || onEditVariant)
  // Badge "Dibayar sebagian" per-pesanan: hanya untuk pembayaran PER-PESANAN (pesanan ini
  // sendiri yang dicicil), BUKAN saat dia jadi induk tagihan gabungan se-meja (badge itu
  // pindah ke header Meja di CartPanel).
  const showPartialBadge = order.payments.length > 0 && !isCombinedParent

  return (
    <section className="bg-neutral-50/80 border border-neutral-200/60 rounded-lg overflow-hidden">
      <header className="flex items-center justify-between px-3 py-2 bg-primary-50/60 border-b border-primary-100/60">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <ClipboardList className="w-4 h-4 text-primary-700 shrink-0" />
          <span className="font-semibold text-body-sm text-neutral-900">
            Pesanan #{tableLabel != null ? `${tableLabel}.${index}` : index}
          </span>
          <span className="text-caption text-neutral-500 tabular-nums">· {time}</span>
          {/* Nomor #N = ronde ke-N di meja ini (dihitung ulang per meja). "Tx #id" kecil
              di sebelahnya = id asli di database, untuk pencocokan/audit. */}
          <span className="text-caption text-neutral-400 tabular-nums">· Tx #{order.id}</span>
          {showPartialBadge && (
            <Badge tone="warning" size="sm">
              Dibayar sebagian
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-caption text-neutral-600 tabular-nums">
            {order.items.length} item
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing((isEditing) => !isEditing)}
              className={
                editing
                  ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-caption font-medium bg-primary-600 text-white hover:bg-primary-700 transition-colors'
                  : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-caption font-medium text-primary-700 hover:bg-primary-100 transition-colors'
              }
            >
              {editing ? (
                <>
                  <Check className="w-3 h-3" /> Selesai
                </>
              ) : (
                <>
                  <Pencil className="w-3 h-3" /> Ubah
                </>
              )}
            </button>
          )}
        </div>
      </header>
      <ul className="divide-y divide-neutral-200/60">
        {order.items.map((item) => (
          <li key={item.id}>
            <PesananItem
              item={item}
              editing={editing}
              onDelete={
                onDeleteItem
                  ? () => onDeleteItem(order.id, item.id, item.menuName)
                  : undefined
              }
              onUpdateQty={
                onUpdateQty ? (newQty) => onUpdateQty(order.id, item.id, newQty) : undefined
              }
              onUpdateNotes={
                onUpdateNotes ? (newNotes) => onUpdateNotes(order.id, item.id, newNotes) : undefined
              }
              onEditVariant={
                onEditVariant ? () => onEditVariant(order.id, item.id) : undefined
              }
              isDeleting={isDeleting}
              isUpdating={isUpdating}
            />
          </li>
        ))}
      </ul>
      <footer className="px-3 py-2 border-t border-neutral-200/60 space-y-2">
        <div className="flex items-center justify-between text-caption text-neutral-600">
          <span>Subtotal Pesanan</span>
          <span className="font-semibold text-neutral-900 tabular-nums">
            {formatCurrency(orderSubtotal)}
          </span>
        </div>
        {/* Bayar per pesanan: pelanggan bisa bayar 1 pesanan saja (mis. A bayar Pesanan #1,
            B bayar #2). Hanya muncul kalau handler ada + boleh bayar. "Bayar (Semua)" tetap
            ada di bawah CartPanel untuk kasus umum bayar satu meja sekaligus. */}
        {/* Tombol bayar-per-pesanan disembunyikan untuk pesanan-anak gabungan (isMergedChild)
            DAN untuk induk gabungan (isCombinedParent) — karena meja sudah jadi satu nota
            gabungan, pembayaran dilanjutkan lewat tombol "Bayar" di bawah, bukan per-pesanan. */}
        {onPayOrder && canPay && order.items.length > 0 && !isMergedChild && !isCombinedParent && (
          <>
            <Button
              variant="outline"
              size="sm"
              fullWidth
              disabled={isSubmitting || payLocked}
              onClick={() => onPayOrder(order)}
              leftIcon={<Receipt className="w-4 h-4" />}
            >
              Bayar Pesanan ini saja
            </Button>
            {payLocked && (
              <p className="text-caption text-neutral-500">
                Selesaikan pesanan lain di meja ini yang sudah dibayar sebagian. 
              </p>
            )}
          </>
        )}
      </footer>
    </section>
  )
}

function PesananItem({
  item,
  editing,
  onDelete,
  onUpdateQty,
  onUpdateNotes,
  onEditVariant,
  isDeleting,
  isUpdating,
}: {
  item: TransactionItem
  /// Mode edit dari kelompok pesanan. false = tampil ringkas (read-only). true =
  /// muncul tombol +/- jumlah, hapus, dan edit catatan.
  editing: boolean
  onDelete?: () => void
  onUpdateQty?: (newQty: number) => void
  onUpdateNotes?: (newNotes: string) => void
  onEditVariant?: () => void
  isDeleting?: boolean
  isUpdating?: boolean
}) {
  const [editingNotes, setEditingNotes] = useState(false)
  const busy = isDeleting || isUpdating
  // Item bisa diganti variannya kalau dia menu varian, atau paket dengan pilihan slot.
  // Menu biasa -> tidak ada yang bisa diganti.
  const canEditVariant =
    item.variantId != null || (item.selections?.some((selection) => !selection.isPreference) ?? false)

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-medium text-neutral-900 line-clamp-2">
            {item.menuName}
          </p>
          {/* Label varian (mis. "Paha · Bakar") */}
          {item.variantLabel && (
            <p className="text-caption text-primary-700 font-medium">{item.variantLabel}</p>
          )}
          <p className="text-caption text-neutral-500 tabular-nums">
            {formatCurrency(item.unitPrice)} × {item.qty}
          </p>
          {/* Pilihan paket + preferensi (mis. suhu). Pesanan lama yang belum punya data
              ini pakai cadangan subOptionsSelected. */}
          {item.selections && item.selections.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {item.selections.map((selection, selectionIndex) => (
                <Badge
                  key={`sel-${selectionIndex}`}
                  tone={selection.isPreference ? 'info' : 'primary'}
                  variant="soft"
                  size="sm"
                >
                  {selection.groupOrSlotLabel}: {selection.chosenLabel}
                </Badge>
              ))}
            </div>
          ) : (
            item.subOptionsSelected &&
            Object.keys(item.subOptionsSelected).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {Object.entries(item.subOptionsSelected).map(([optionLabel, optionValue]) => (
                  <Badge key={optionLabel} tone="primary" variant="soft" size="sm">
                    {optionValue}
                  </Badge>
                ))}
              </div>
            )
          )}
          {/* Tombol ganti varian/paket - hanya saat mode edit + item memang punya varian/paket */}
          {editing && onEditVariant && canEditVariant && (
            <button
              type="button"
              onClick={onEditVariant}
              disabled={busy}
              className="text-caption text-primary-700 hover:text-primary-900 mt-1.5 inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Replace className="w-3 h-3" />
              Ubah varian
            </button>
          )}
          {/* Catatan: mode baca tampilkan 📝 kalau ada; mode edit munculkan tombol + kolom isian */}
          {editing && editingNotes && onUpdateNotes ? (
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
              placeholder="Catatan (mis. kurang manis)"
              containerClassName="mt-2"
            />
          ) : (
            <>
              {item.notes && (
                <p className="text-caption text-neutral-600 mt-1.5 italic line-clamp-2">
                  📝 {item.notes}
                </p>
              )}
              {editing && onUpdateNotes && (
                <button
                  type="button"
                  onClick={() => setEditingNotes(true)}
                  className="text-caption text-neutral-500 hover:text-neutral-800 mt-1.5 inline-flex items-center gap-1"
                  disabled={busy}
                >
                  <Pencil className="w-3 h-3" />
                  {item.notes ? 'Ubah catatan' : 'Tambah catatan'}
                </button>
              )}
            </>
          )}
        </div>
        <div className="flex items-start gap-1.5 shrink-0">
          <p className="text-body-sm font-semibold text-neutral-900 whitespace-nowrap tabular-nums">
            {formatCurrency(item.subtotal)}
          </p>
          {editing && onDelete && (
            <IconButton
              label="Hapus item"
              icon={<Trash2 />}
              variant="ghost"
              size="sm"
              onClick={onDelete}
              disabled={busy}
              className="text-danger-600 hover:bg-danger-50"
            />
          )}
        </div>
      </div>
      {/* Tombol +/- jumlah - hanya muncul saat mode edit + handler-nya ada */}
      {editing && onUpdateQty && (
        <div className="mt-2 flex items-center gap-1">
          <IconButton
            label="Kurangi qty"
            icon={<Minus />}
            variant="outline"
            size="sm"
            onClick={() => onUpdateQty(item.qty - 1)}
            disabled={busy || item.qty <= 1}
          />
          <span className="min-w-[2.25rem] text-center text-body-sm font-semibold tabular-nums">
            {item.qty}
          </span>
          <IconButton
            label="Tambah qty"
            icon={<Plus />}
            variant="outline"
            size="sm"
            onClick={() => onUpdateQty(item.qty + 1)}
            disabled={busy}
          />
        </div>
      )}
    </div>
  )
}
