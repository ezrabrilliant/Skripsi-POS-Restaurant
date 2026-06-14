// PosPage - View (Blade page) untuk fitur POS.
//
// Halaman ini SENGAJA tipis: semua logika (data, aksi, mutasi, invalidasi cache) ada di
// Controller usePosData(). PosPage cukup memanggil hook itu, lalu menyusun komponen anak
// (MenuGrid, CartPanel, modal-modal) dan membagikan data + aksi dari `pos` ke mereka.

import { ShoppingCart, Wallet, ArrowLeft, Info, AlertTriangle } from 'lucide-react'
import MenuGrid from '@/components/MenuGrid'
import CartPanel from '@/components/CartPanel'
import VariantPickerModal from '@/components/VariantPickerModal'
import PaymentModal from '@/components/PaymentModal'
import OpenShiftDialog from '@/components/OpenShiftDialog'
import OverdueShiftGate from '@/components/OverdueShiftGate'
import type { Shift, UserRole } from '@/types'
import { cn } from '@/lib/utils'
import { Button, IconButton, Sheet } from '@/design-system/primitives'
import { usePosData } from './usePosData'

export default function PosPage() {
  const pos = usePosData()

  // REV 2.3 shift-decoupling: gate 3-case per jumlah shift aktif.
  if (!pos.shiftLoading && pos.activeShifts.length !== 1) {
    return (
      <>
        <ShiftGate
          activeShifts={pos.activeShifts}
          role={pos.user?.role ?? 'waiter'}
          onOpenShift={() => pos.setShowOpenShiftDialog(true)}
          onGoToSettlement={() => pos.navigate('/settlement')}
        />
        {pos.showOpenShiftDialog && (
          <OpenShiftDialog
            onClose={() => pos.setShowOpenShiftDialog(false)}
            onSuccess={pos.handleOpenShiftSuccess}
          />
        )}
      </>
    )
  }

  // REV 2.12: shift tunggal yang aktif tapi sudah basi -> blok input, arahkan tutup.
  if (!pos.shiftLoading && pos.overdueShift) {
    return <OverdueShiftGate shift={pos.overdueShift} onGoToSettlement={() => pos.navigate('/settlement')} />
  }

  return (
    <div className="h-full flex flex-col md:flex-row w-full">
      {/* Menu grid */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Header disamakan dgn token PageHeader (bar putih pinned) - tetap custom
            karena butuh leading back-button + layout 2 kolom kasir (bukan full-width). */}
        <header className="bg-white border-b border-neutral-200 px-3 sm:px-4 py-2.5 flex items-center gap-3 pt-safe md:pt-2.5">
          <IconButton
            label="Kembali"
            icon={<ArrowLeft />}
            variant="ghost"
            size="sm"
            onClick={() => pos.navigate(-1)}
            className="md:hidden"
          />
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-title text-neutral-900 leading-tight truncate">
              Input Order
            </h1>
            <p className="text-caption text-neutral-500 truncate">
              Shift {pos.singleActiveShift?.type ?? '-'} · {pos.singleActiveShift?.cashierName ?? ''}
            </p>
          </div>
        </header>
        <MenuGrid menus={pos.menus} onMenuClick={pos.handleMenuClick} loading={pos.menusLoading} />
      </div>

      {/* Cart desktop */}
      <div className="hidden md:flex w-80 lg:w-96 flex-shrink-0">
        <CartPanel
          disabled={pos.isCreating}
          onSubmit={pos.handleSubmit}
          onSubmitAndPay={pos.handleSubmitAndPay}
          isSubmitting={pos.isCreating}
          viewMode={pos.isViewMode}
          activeOrders={pos.activeOrders}
          openTakeaways={pos.openTakeaways}
          onAddPesanan={pos.handleAddPesanan}
          onCancelInput={pos.handleCancelInput}
          onPayTable={pos.handlePayTable}
          onPayTakeaway={pos.handlePayOrder}
          onPayOrder={pos.handlePayOrder}
          onDeleteItem={pos.handleDeleteItem}
          onUpdateItemQty={pos.handleUpdateItemQty}
          onUpdateItemNotes={pos.handleUpdateItemNotes}
          onEditVariant={pos.handleEditVariant}
          isDeleting={pos.isDeletingItem}
          isUpdatingItem={pos.isUpdatingItem}
          occupiedTables={pos.occupiedTableNumbers}
        />
      </div>

      {/* Cart FAB + Sheet mobile */}
      <div
        className="md:hidden fixed right-4 z-sticky"
        style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom) + 0.75rem)', zIndex: 20 }}
      >
        <IconButton
          label={`Buka pesanan (${pos.totalItems} item)`}
          icon={<ShoppingCart />}
          variant="solid"
          size="lg"
          onClick={() => pos.setShowMobileCart(true)}
          badge={pos.totalItems > 0 ? (pos.totalItems > 9 ? '9+' : pos.totalItems) : undefined}
          className="shadow-lg rounded-full"
        />
      </div>

      <Sheet
        open={pos.showMobileCart}
        onOpenChange={pos.setShowMobileCart}
        side="bottom"
        height="85vh"
        hideHeader
      >
        <div className="h-full">
          <CartPanel
            disabled={pos.isCreating}
            onSubmit={pos.handleSubmit}
            onSubmitAndPay={pos.handleSubmitAndPay}
            isSubmitting={pos.isCreating}
            viewMode={pos.isViewMode}
            activeOrders={pos.activeOrders}
            openTakeaways={pos.openTakeaways}
            onAddPesanan={pos.handleAddPesanan}
            onCancelInput={pos.handleCancelInput}
            onPayTable={pos.handlePayTable}
            onPayTakeaway={pos.handlePayOrder}
            onPayOrder={pos.handlePayOrder}
            onDeleteItem={pos.handleDeleteItem}
            onUpdateItemQty={pos.handleUpdateItemQty}
            onUpdateItemNotes={pos.handleUpdateItemNotes}
            onEditVariant={pos.handleEditVariant}
            isDeleting={pos.isDeletingItem}
            isUpdatingItem={pos.isUpdatingItem}
            occupiedTables={pos.occupiedTableNumbers}
          />
        </div>
      </Sheet>

      {/* REV 2.10: generic variant/paket picker modal */}
      {pos.pickerMenu && (
        <VariantPickerModal
          menu={pos.pickerMenu}
          onConfirm={pos.handlePickerConfirm}
          onClose={() => pos.setPickerMenu(null)}
        />
      )}

      {/* REV 2.14: modal edit varian/paket item Pesanan terbuka (pre-filled). */}
      {pos.variantEdit && (
        <VariantPickerModal
          menu={pos.variantEdit.menu}
          initialItem={pos.variantEdit.item}
          confirmLabel="Simpan Perubahan"
          onConfirm={pos.handleChangeVariant}
          onClose={() => pos.setVariantEdit(null)}
        />
      )}

      {/* REV 2.5: Payment modal - stateful. PosPage kirim transactionId target +
          candidateSourceIds[] (kalau multi-Pesanan dineIn). PaymentModal handle
          picker UI + merge+addPayment atomic. Empty candidates = single Tx mode. */}
      {pos.paymentTransactionId !== null && (
        <PaymentModal
          transactionId={pos.paymentTransactionId}
          tableNumber={pos.paymentTableNumber}
          candidateSourceIds={pos.paymentCandidates}
          onClose={() => {
            pos.setPaymentTransactionId(null)
            pos.setPaymentTableNumber(null)
            pos.setPaymentCandidates([])
          }}
          onSuccess={pos.handlePaymentSuccess}
        />
      )}
    </div>
  )
}

// REV 2.3 shift-decoupling: gate render 3-case per jumlah shift aktif × role.
function ShiftGate({
  activeShifts,
  role,
  onOpenShift,
  onGoToSettlement,
}: {
  activeShifts: Shift[]
  role: UserRole
  onOpenShift: () => void
  onGoToSettlement: () => void
}) {
  const count = activeShifts.length

  if (count === 0) {
    const isCashier = role === 'cashier'
    return (
      <div className="h-full flex items-center justify-center px-4 py-8">
        <div className="bg-white rounded-2xl p-6 max-w-sm w-full text-center shadow-sm border border-neutral-200/60">
          <div
            className={cn(
              'w-14 h-14 rounded-full mx-auto mb-3 flex items-center justify-center',
              isCashier
                ? 'bg-warning-100 text-warning-700'
                : 'bg-info-50 text-info-700',
            )}
          >
            {isCashier ? <Wallet className="w-7 h-7" /> : <Info className="w-7 h-7" />}
          </div>
          <h2 className="text-title font-semibold text-neutral-900 mb-1">
            Belum ada shift kasir aktif
          </h2>
          <p className="text-body-sm text-neutral-600 mb-4">
            {isCashier
              ? 'Buka kasir dengan modal awal cash sebelum bisa menerima order.'
              : 'Kasir harus buka shift dulu sebelum order bisa dimasukkan. Hubungi salah satu kasir.'}
          </p>
          {isCashier && (
            <Button variant="primary" size="md" fullWidth onClick={onOpenShift}>
              Buka Kasir Sekarang
            </Button>
          )}
        </div>
      </div>
    )
  }

  // Case C: 2+ active shifts -> block input sampai salah satu ditutup.
  return (
    <div className="h-full flex items-center justify-center px-4 py-8">
      <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-sm border border-warning-200">
        <div className="w-14 h-14 bg-warning-100 text-warning-700 rounded-full mx-auto mb-3 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <h2 className="text-title font-semibold text-neutral-900 mb-1 text-center">
          Ada {count} shift aktif
        </h2>
        <p className="text-body-sm text-neutral-600 mb-3 text-center">
          Rekap fiskal jadi ambigu kalau ada lebih dari satu shift terbuka. Tutup salah satu
          shift dulu sebelum input order baru.
        </p>
        <ul className="text-body-sm text-neutral-700 space-y-1 mb-4">
          {activeShifts.map((shift) => (
            <li key={shift.id}>
              · Shift #{shift.id} {shift.type ? `(${shift.type})` : ''} - {shift.cashierName ?? 'kasir'}
            </li>
          ))}
        </ul>
        <Button variant="primary" size="md" fullWidth onClick={onGoToSettlement}>
          Ke Halaman Tutup Shift
        </Button>
      </div>
    </div>
  )
}
