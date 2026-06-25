// ActiveTakeawaysView — tampilan daftar pesanan bungkus yang masih berjalan.
//
// Tiap pesanan bungkus digambar sebagai satu kartu, dengan tombol Bayar sendiri
// (owner + kasir). Beda dari ActiveOrdersView (makan di tempat): bungkus tidak pakai
// meja dan tidak digabung — tiap pesanan berdiri sendiri dan dibayar satu per satu.

import { useState } from 'react'
import { Package, Receipt, Trash2, Minus, Plus, Pencil, Check } from 'lucide-react'
import type { Transaction, TransactionItem } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Badge, Button, IconButton, Input } from '@/design-system/primitives'

interface Props {
  takeaways: Transaction[]
  /// Bayar satu pesanan bungkus. Disembunyikan untuk waiter (diatur oleh parent).
  onPay?: (takeaway: Transaction) => void
  /// Apakah pengguna boleh memproses pembayaran (owner + kasir). Waiter false.
  canPay: boolean
  isSubmitting?: boolean
  /// Hapus item dari pesanan. Halaman yang konfirmasi + simpan ke server.
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  /// Ubah jumlah item.
  onUpdateQty?: (transactionId: number, itemId: number, newQty: number) => void
  /// Ubah catatan item.
  onUpdateNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  /// Matikan tombol selama proses berjalan.
  isDeleting?: boolean
  isUpdating?: boolean
}

const TIME_FMT = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export default function ActiveTakeawaysView({
  takeaways,
  onPay,
  canPay,
  isSubmitting,
  onDeleteItem,
  onUpdateQty,
  onUpdateNotes,
  isDeleting,
  isUpdating,
}: Props) {
  return (
    <div className="space-y-3">
      {takeaways.map((takeaway) => (
        <TakeawayCard
          key={takeaway.id}
          takeaway={takeaway}
          onPay={onPay}
          canPay={canPay}
          isSubmitting={isSubmitting}
          onDeleteItem={onDeleteItem}
          onUpdateQty={onUpdateQty}
          onUpdateNotes={onUpdateNotes}
          isDeleting={isDeleting}
          isUpdating={isUpdating}
        />
      ))}
    </div>
  )
}

function TakeawayCard({
  takeaway,
  onPay,
  canPay,
  isSubmitting,
  onDeleteItem,
  onUpdateQty,
  onUpdateNotes,
  isDeleting,
  isUpdating,
}: {
  takeaway: Transaction
  onPay?: (takeaway: Transaction) => void
  canPay: boolean
  isSubmitting?: boolean
  onDeleteItem?: (transactionId: number, itemId: number, itemLabel: string) => void
  onUpdateQty?: (transactionId: number, itemId: number, newQty: number) => void
  onUpdateNotes?: (transactionId: number, itemId: number, newNotes: string) => void
  isDeleting?: boolean
  isUpdating?: boolean
}) {
  const time = TIME_FMT.format(new Date(takeaway.createdAt))
  const itemCount = takeaway.items.length
  const subtotalSum = takeaway.items.reduce((sum, item) => sum + item.subtotal, 0)
  const [editing, setEditing] = useState(false)
  const canEdit = !!(onDeleteItem || onUpdateQty || onUpdateNotes)

  return (
    <section className="bg-neutral-50/80 border border-neutral-200/60 rounded-lg overflow-hidden">
      <header className="flex items-center justify-between px-3 py-2 bg-primary-50/60 border-b border-primary-100/60">
        <div className="flex items-center gap-2 min-w-0">
          <Package className="w-4 h-4 text-primary-700 shrink-0" />
          <span className="font-semibold text-body-sm text-neutral-900">
            #{takeaway.id} Takeaway
          </span>
          <span className="text-caption text-neutral-500 tabular-nums">· {time}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-caption text-neutral-600 tabular-nums">{itemCount} item</span>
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
        {takeaway.items.map((item) => (
          <li key={item.id}>
            <TakeawayItem
              item={item}
              editing={editing}
              onDelete={
                onDeleteItem
                  ? () => onDeleteItem(takeaway.id, item.id, item.menuName)
                  : undefined
              }
              onUpdateQty={
                onUpdateQty ? (newQty) => onUpdateQty(takeaway.id, item.id, newQty) : undefined
              }
              onUpdateNotes={
                onUpdateNotes ? (newNotes) => onUpdateNotes(takeaway.id, item.id, newNotes) : undefined
              }
              isDeleting={isDeleting}
              isUpdating={isUpdating}
            />
          </li>
        ))}
      </ul>
      <footer
        className={cn(
          'px-3 py-2 border-t border-neutral-200/60 flex items-center justify-between gap-2',
          canPay && 'flex-wrap',
        )}
      >
        <div className="flex items-center gap-2">
          <span className="text-caption text-neutral-600">Subtotal</span>
          <span className="text-body-sm font-semibold text-neutral-900 tabular-nums">
            {formatCurrency(subtotalSum)}
          </span>
        </div>
        {canPay && onPay && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onPay(takeaway)}
            loading={isSubmitting}
            leftIcon={<Receipt className="w-4 h-4" />}
          >
            Bayar
          </Button>
        )}
      </footer>
    </section>
  )
}

function TakeawayItem({
  item,
  editing,
  onDelete,
  onUpdateQty,
  onUpdateNotes,
  isDeleting,
  isUpdating,
}: {
  item: TransactionItem
  /// Mode edit dari kartu bungkus. false = tampil ringkas; true = muncul +/- jumlah,
  /// hapus, dan edit catatan.
  editing: boolean
  onDelete?: () => void
  onUpdateQty?: (newQty: number) => void
  onUpdateNotes?: (newNotes: string) => void
  isDeleting?: boolean
  isUpdating?: boolean
}) {
  const [editingNotes, setEditingNotes] = useState(false)
  const busy = isDeleting || isUpdating

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-medium text-neutral-900 line-clamp-2">
            {item.menuName}
          </p>
          <p className="text-caption text-neutral-500 tabular-nums">
            {formatCurrency(item.unitPrice)} × {item.qty}
          </p>
          {item.subOptionsSelected && Object.keys(item.subOptionsSelected).length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {Object.entries(item.subOptionsSelected).map(([optionLabel, optionValue]) => (
                <Badge key={optionLabel} tone="primary" variant="soft" size="sm">
                  {optionValue}
                </Badge>
              ))}
            </div>
          )}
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
