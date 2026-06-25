// PosPage - View (Blade page) untuk fitur POS.
//
// Halaman ini SENGAJA tipis: semua logika (data, aksi, mutasi, invalidasi cache) ada di
// Controller usePosData(). PosPage cukup memanggil hook itu, lalu menyusun komponen anak
// (MenuGrid, CartPanel, modal-modal) dan membagikan data + aksi dari `pos` ke mereka.
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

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

  // Penjaga shift: tampilan beda tergantung berapa shift yang sedang aktif (0 / 1 / 2+).
  if (!pos.shiftLoading && pos.activeShifts.length !== 1) {
    return (
      <>
        {/* 
            [shifts.service.ts getActiveShifts] 
            
            shift yang sedang aktif (nama kasir + tipe shift di header):
            SELECT s.id, s.type, s.date, s.cashier_id, s.opening_cash, u.name AS cashier_name
            FROM shifts s
            JOIN users u ON u.id = s.cashier_id
            WHERE s.active_marker = 1
            ORDER BY s.created_at DESC;
            */}
        <ShiftGate
          activeShifts={pos.activeShifts}
          role={pos.user?.role ?? 'waiter'}
          onOpenShift={() => pos.setShowOpenShiftDialog(true)}
          onGoToSettlement={() => pos.navigate('/settlement')}
        />
        {pos.showOpenShiftDialog && (
          /* [shifts.service.ts openShift] — buka kasir:
             INSERT INTO shifts (date, type, cashier_id, opening_cash, active_marker, created_at)
             VALUES (CURDATE(), 'pagi', :cashier_id, :opening_cash, 1, NOW()); */
          <OpenShiftDialog
            onClose={() => pos.setShowOpenShiftDialog(false)}
            onSuccess={pos.handleOpenShiftSuccess}
          />
        )}
      </>
    )
  }

  // Satu shift aktif tapi sudah lewat harinya → blokir input, arahkan ke Tutup Kasir.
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
        {/*
            [menus.service.ts listMenus]  (varian/paket ikut dimuat untuk picker, bukan grid)

            daftar menu di grid (nama, kategori, harga, stok) + diurutkan "terlaris" → kategori → nama:
            SELECT m.id, m.name, m.category, m.price, m.stock_type, ps.current_qty, ps.min_stock,
              COALESCE(sold.terjual, 0) AS terjual
            FROM menus m
            LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
            LEFT JOIN (
              SELECT ti.menu_id, SUM(ti.qty) AS terjual
              FROM transaction_items ti
              JOIN transactions t ON t.id = ti.transaction_id
              WHERE t.status = 'paid' AND t.merged_into_id IS NULL
              GROUP BY ti.menu_id
            ) sold ON sold.menu_id = m.id
            WHERE m.is_active = 1 AND m.pos_visible = 1
            ORDER BY terjual DESC, m.category ASC, m.name ASC;
            */}
        <MenuGrid menus={pos.menus} onMenuClick={pos.handleMenuClick} loading={pos.menusLoading} />
      </div>

      {/* Cart desktop */}
      <div className="hidden md:flex w-80 lg:w-96 flex-shrink-0">
        {/*
            [transactions.service.ts] — efek stok, audit, auto-void, gabung: QUERY-DATABASE.md

            menampilkan pesanan:
            SELECT * FROM transactions WHERE table_number = :meja AND status = 'open';
            SELECT ti.*, m.name AS menu_name FROM transaction_items ti JOIN menus m ON m.id = ti.menu_id
              WHERE ti.transaction_id IN (SELECT id FROM transactions WHERE table_number = :meja AND status = 'open');
            SELECT * FROM transaction_payments
              WHERE transaction_id IN (SELECT id FROM transactions WHERE table_number = :meja AND status = 'open');  -- pembayaran (kalau dicicil)
            SELECT * FROM transactions WHERE status = 'open' AND order_type = 'takeaway';                         -- bungkus
            SELECT * FROM transactions WHERE status = 'open' AND order_type = 'dine_in' AND DATE(created_at) = CURDATE();  -- semua meja hari ini

            aksi tombol (statement inti):
            Submit  : INSERT INTO transactions (...);  INSERT INTO transaction_items (...);
            +/-     : UPDATE transaction_items SET qty = :qty, subtotal = :harga * :qty WHERE id = :item_id;
            catatan : UPDATE transaction_items SET notes = :catatan WHERE id = :item_id;
            hapus   : DELETE FROM transaction_items WHERE id = :item_id;
          */}
        <CartPanel
          disabled={pos.isCreating}
          onSubmit={pos.handleSubmit}
          onSubmitAndPay={pos.handleSubmitAndPay}
          isSubmitting={pos.isCreating}
          viewMode={pos.isViewMode}
          activeOrders={pos.activeOrders}
          tableOrders={pos.tableOrders}
          tableLevelPartiallyPaid={pos.tableLevelPartiallyPaid}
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
          partialPaidTables={pos.partialPaidTableNumbers}
          mergedAwayTables={pos.mergedAwayTableNumbers}
          mergedTargetTables={pos.mergedTargetTableNumbers}
          isMergedAway={pos.isSelectedTableMergedAway}
          mergedAwayOrders={pos.mergedAwayOrders}
          mergedTargetTableNumber={pos.mergedTargetTableNumber}
          onPayMerged={pos.handlePayMergedTarget}
          mergedInGroups={pos.mergedInGroups}
          onUnmergeTable={pos.handleUnmergeTable}
          isUnmerging={pos.isUnmergingTable}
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
          tableOrders={pos.tableOrders}
          tableLevelPartiallyPaid={pos.tableLevelPartiallyPaid}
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
          partialPaidTables={pos.partialPaidTableNumbers}
          mergedAwayTables={pos.mergedAwayTableNumbers}
          mergedTargetTables={pos.mergedTargetTableNumbers}
          isMergedAway={pos.isSelectedTableMergedAway}
          mergedAwayOrders={pos.mergedAwayOrders}
          mergedTargetTableNumber={pos.mergedTargetTableNumber}
          onPayMerged={pos.handlePayMergedTarget}
          mergedInGroups={pos.mergedInGroups}
          onUnmergeTable={pos.handleUnmergeTable}
          isUnmerging={pos.isUnmergingTable}
        />
        </div>
      </Sheet>

      {/* Bagian pilih varian/paket, kalau picker menu terisi, PosPage render VariantPickerModal */}
      {pos.pickerMenu && (
        <VariantPickerModal
          menu={pos.pickerMenu}
          onConfirm={pos.handlePickerConfirm}
          onClose={() => pos.setPickerMenu(null)}
        />
      )}

      {/* Bagian ubah varian/paket item pesanan yang sudah ada (terisi pilihan lamanya). */}
      {pos.variantEdit && (
        <VariantPickerModal
          menu={pos.variantEdit.menu}
          initialItem={pos.variantEdit.item}
          confirmLabel="Simpan Perubahan"
          onConfirm={pos.handleChangeVariant}
          onClose={() => pos.setVariantEdit(null)}
        />
      )}

      {/* Bagian Pembayaran. PosPage mengirim pesanan yang dibayar + daftar pesanan
          lain di meja yang bisa ikut digabung saat bayar (kosong = bayar satu pesanan saja). */}
      {/* 
          [usePaymentFlow → transactions.service.ts byId + addPayment + merge] 
          Bagian Pembayaran
          
          pesanan yang dibayar:
            SELECT * FROM transactions WHERE id = :txId;
          Itemnya (+ nama menu):
            SELECT ti.*, m.name AS menu_name
            FROM transaction_items ti
            JOIN menus m ON m.id = ti.menu_id
            WHERE ti.transaction_id = :txId;
          Pembayarannya (+ pencatat):
            SELECT tp.*, u.name AS recorded_by
            FROM transaction_payments tp
            JOIN users u ON u.id = tp.recorded_by_id
            WHERE tp.transaction_id = :txId;
          Pilihan metode bayar aktif:
            SELECT * FROM payment_methods WHERE is_active = 1 ORDER BY display_order;

          saat konfirmasi bayar (bisa >1 baris untuk split tender):
            INSERT INTO transaction_payments (transaction_id, method, bank, amount, cash_received, recorded_by_id, recorded_at)
            VALUES (:txId, :method, :bank, :amount, :cash_received, :user_id, NOW());
          Gabung meja:
            UPDATE transactions SET merged_into_id = :induk WHERE id = :sumber;
          */}
      {pos.paymentTransactionId !== null && (
        <PaymentModal
          transactionId={pos.paymentTransactionId}
          tableNumber={pos.paymentTableNumber}
          candidateSourceIds={pos.paymentCandidates}
          allowCombine={pos.paymentAllowCombine}
          onClose={() => {
            pos.setPaymentTransactionId(null)
            pos.setPaymentTableNumber(null)
            pos.setPaymentCandidates([])
            pos.setPaymentAllowCombine(false)
          }}
          onSuccess={pos.handlePaymentSuccess}
        />
      )}
    </div>
  )
}

// Penjaga shift: menampilkan layar yang sesuai menurut jumlah shift aktif + peran.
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
