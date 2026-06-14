// Controller untuk fitur POS (pola "Controller" ala Laravel).
//
// Semua pengambilan data (useQuery), aksi/mutasi (useMutation), state, perhitungan
// turunan, dan invalidasi cache dikumpulkan DI SINI. PosPage (View) cukup memanggil
// usePosData() lalu menampilkan hasilnya - View tidak query/mutate/atur-cache sendiri.
//
// Mode UI (deduced dari cart state + active orders + inputMode):
//   - viewMode: dineIn + meja dipilih + ada activeOrders + !inputMode
//     -> CartPanel render ActiveOrdersView read-only + tombol Tambah Pesanan/Bayar.
//   - addPesanan mode: viewMode false + ada activeOrders + dineIn
//     -> CartPanel render cart input + tombol Batal/Submit Pesanan (Tx baru).
//   - inputNew mode: takeaway ATAU (dineIn + meja kosong)
//     -> CartPanel render cart input + tombol Simpan/Bayar.

import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { shiftService } from '@/services/shiftService'
import { transactionService } from '@/services/transactionService'
import { useCartStore, cartItemCount } from '@/stores/cartStore'
import { resolveStockUsage } from '@/lib/stock'
import { useStock } from '@/hooks/useStock'
import { useAuthStore } from '@/stores/authStore'
import { queryKeys } from '@/lib/queryKeys'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'
import type { Menu, Transaction, TransactionItem } from '@/types'
import type { VariantPickResult } from '@/components/VariantPickerModal'

export function usePosData() {
  const navigate = useNavigate()
  const { tableNumber: urlTable } = useParams<{ tableNumber?: string }>()
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()
  const { user } = useAuthStore()

  const [showMobileCart, setShowMobileCart] = useState(false)
  // REV 2.10: menu varian/paket yang lagi dipilih via VariantPickerModal.
  const [pickerMenu, setPickerMenu] = useState<Menu | null>(null)
  const [showOpenShiftDialog, setShowOpenShiftDialog] = useState(false)
  // REV 2.4: mode input vs view (read-only) di CartPanel.
  const [inputMode, setInputMode] = useState(false)
  // REV 2.5: target pembayaran (Tx + meja + kandidat merge). Diset oleh
  // handleSubmitAndPay / handlePayTable / handlePayOrder. PaymentModal kemudian
  // owns addPayment/removePayment lifecycle + own query subscription.
  const [paymentTransactionId, setPaymentTransactionId] = useState<number | null>(null)
  const [paymentTableNumber, setPaymentTableNumber] = useState<number | null>(null)
  const [paymentCandidates, setPaymentCandidates] = useState<number[]>([])

  // edit varian item Pesanan terbuka. Set oleh handleEditVariant,
  // mengontrol VariantPickerModal kedua (mode edit, pre-filled dari item tersimpan).
  const [variantEdit, setVariantEdit] = useState<{
    transactionId: number
    itemId: number
    menu: Menu
    item: TransactionItem
  } | null>(null)

  const cart = useCartStore()
  // Connector stok tunggal: sisa & cap stok yang sudah memperhitungkan isi cart.
  const stock = useStock()

  // Jika datang dari /pos/:tableNumber, preset tableNumber + orderType=dineIn.
  useEffect(() => {
    if (urlTable) {
      const parsedTableNumber = Number(urlTable)
      if (Number.isInteger(parsedTableNumber) && parsedTableNumber >= 1 && parsedTableNumber <= 9) {
        cart.setOrderType('dineIn')
        cart.setTableNumber(parsedTableNumber)
      }
    }
  }, [urlTable])

  // saat pindah meja atau ganti orderType, reset inputMode HANYA kalau cart kosong -
  // supaya view mode bisa auto-engage di context baru. Kalau cart ada items (user lagi
  // build pesanan), JANGAN reset apapun (build-then-assign UX).
  useEffect(() => {
    if (cart.items.length === 0) {
      setInputMode(false)
    }
  }, [cart.tableNumber, cart.orderType])

  // ambil daftar menu (active only + info stok + urut terlaris).
  const { data: menus = [], isLoading: menusLoading } = useQuery({
    queryKey: queryKeys.menusPos,
    queryFn: () =>
      menuService.list({ activeOnly: true, includeStock: true, includePopularity: true }),
  })

  const { data: activeShifts = [], isLoading: shiftLoading } = useQuery({
    queryKey: queryKeys.activeShifts,
    queryFn: () => shiftService.getActiveShifts(),
    refetchInterval: 25_000,
    refetchOnMount: 'always',
  })
  // REV 2.3 shift-decoupling: pakai single active shift untuk header info + create payload.
  const singleActiveShift = activeShifts.length === 1 ? activeShifts[0]! : null

  // REV 2.4: pesanan aktif per meja (untuk view mode dineIn).
  const { data: activeOrders = [] } = useQuery({
    queryKey: queryKeys.transactions.byTable(cart.tableNumber),
    queryFn: () => transactionService.listByTable(cart.tableNumber!, 'open'),
    enabled: cart.orderType === 'dineIn' && cart.tableNumber !== null,
  })

  // REV 2.4: takeaway terbuka (untuk view mode takeaway). Tiap takeaway = Tx independen.
  const { data: openTakeaways = [] } = useQuery({
    queryKey: queryKeys.transactions.openTakeaway,
    queryFn: () => transactionService.list({ status: 'open', orderType: 'takeaway' }),
    enabled: cart.orderType === 'takeaway',
  })

  // REV 2.13: okupansi meja sistem-wide untuk marker di picker CartPanel. Reuse cache
  // key TablesPage (open-today) supaya tidak ada fetch ganda.
  const today = new Date().toISOString().substring(0, 10)
  const { data: openDineInToday = [] } = useQuery({
    queryKey: queryKeys.transactions.openToday,
    queryFn: () =>
      transactionService.list({ status: 'open', orderType: 'dineIn', date: today }),
    refetchInterval: 30_000,
  })
  const occupiedTableNumbers = new Set<number>()
  for (const transaction of openDineInToday) {
    if (transaction.tableNumber !== null && transaction.mergedIntoId === null) {
      occupiedTableNumbers.add(transaction.tableNumber)
    }
  }

  // Derived mode: viewMode true -> CartPanel render ActiveOrdersView/ActiveTakeawaysView.
  const isDineInViewMode =
    cart.orderType === 'dineIn' && cart.tableNumber !== null && activeOrders.length > 0 && !inputMode
  const isTakeawayViewMode =
    cart.orderType === 'takeaway' && openTakeaways.length > 0 && !inputMode
  const isViewMode = isDineInViewMode || isTakeawayViewMode

  // Cache yang basi setelah pesanan dibuat/diubah/dihapus. Dikumpulkan di SATU tempat
  // supaya tiap mutation tidak perlu mengulang daftar invalidasi (sumber bug stale-cache).
  // queryKeys.transactions.all = prefix ['transactions'] -> mencakup byTable + openTakeaway + openToday.
  const invalidateAfterOrderChange = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
    queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
  }

  const createMutation = useMutation({
    mutationFn: transactionService.create,
    onSuccess: (transaction) => {
      toast.success(`Tx #${transaction.id} disimpan`)
      invalidateAfterOrderChange()
      // REV 2.4: clearItems (bukan reset penuh) supaya tableNumber/orderType tetap -
      // view mode auto-engage setelah Tx baru muncul di activeOrders/openTakeaways.
      cart.clearItems()
      setInputMode(false)
      setShowMobileCart(false)
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Gagal membuat transaksi')
      if (/buka shift|shift kasir aktif/i.test(error.message)) {
        queryClient.invalidateQueries({ queryKey: queryKeys.activeShifts })
      }
    },
  })

  const deleteItemMutation = useMutation({
    mutationFn: (input: { transactionId: number; itemId: number }) =>
      transactionService.deleteItem(input.transactionId, input.itemId),
    onSuccess: () => {
      toast.success('Item dihapus')
      invalidateAfterOrderChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal hapus item'),
  })

  // REV 2.4: update qty + notes per item dari Pesanan open. Backend adjust stock delta
  // + audit log + recompute subtotal.
  const updateItemMutation = useMutation({
    mutationFn: (input: { transactionId: number; itemId: number; qty?: number; notes?: string | null }) =>
      transactionService.updateItem(input.transactionId, input.itemId, {
        qty: input.qty,
        notes: input.notes,
      }),
    onSuccess: () => {
      invalidateAfterOrderChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal update item'),
  })

  // REV 2.14: ubah varian/paket item Pesanan terbuka. Backend reverse stok lama ->
  // apply stok baru + update harga/cost/subtotal.
  const changeVariantMutation = useMutation({
    mutationFn: (input: {
      transactionId: number
      itemId: number
      variantId?: number | null
      paketChoices?: Record<
        string,
        { targetMenuId: number; variantId?: number | null; chosenLabel: string }
      >
      preferences?: { groupLabel: string; chosenLabel: string }[]
    }) =>
      transactionService.changeItemVariant(input.transactionId, input.itemId, {
        variantId: input.variantId,
        paketChoices: input.paketChoices,
        preferences: input.preferences,
      }),
    onSuccess: () => {
      toast.success('Varian item diperbarui')
      invalidateAfterOrderChange()
      setVariantEdit(null)
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal mengubah varian'),
  })

  // klik kartu menu: varian/paket -> buka picker; simple -> langsung tambah ke cart.
  const handleMenuClick = (menu: Menu) => {
    if (menu.kind === 'variant' || menu.kind === 'paket') {
      setPickerMenu(menu)
      return
    }
    const stockUsage = resolveStockUsage(menu)
    if (stock.isAtStockLimit(stockUsage)) {
      toast.error(`Stok ${menu.name} tidak cukup`)
      return
    }
    // klik = "tambah ke cart" + auto-switch ke input mode supaya cart langsung terlihat.
    setInputMode(true)
    cart.addItem({
      menuId: menu.id,
      menuName: menu.name,
      price: menu.price,
      subOptionsSelected: null,
      stockUsage,
    })
  }

  // VariantPickerModal confirm -> addItem dengan varian/paket/preferences.
  const handlePickerConfirm = (result: VariantPickResult) => {
    if (!pickerMenu) return
    // Guard stok di titik tambah (lihat addingExceedsStock). result.stockUsage sudah
    // mengikuti SKU (incl hop varian) dari resolveStockUsage di picker.
    if (stock.isAtStockLimit(result.stockUsage)) {
      toast.error(`Stok untuk ${pickerMenu.name} tidak cukup`)
      return
    }
    setInputMode(true)
    cart.addItem({
      menuId: result.menuId,
      menuName: pickerMenu.name,
      price: pickerMenu.price,
      unitPrice: result.unitPrice,
      variantId: result.variantId ?? null,
      variantLabel: result.variantLabel ?? null,
      paketChoices: result.paketChoices ?? null,
      preferences: result.preferences ?? null,
      stockUsage: result.stockUsage,
    })
    setPickerMenu(null)
  }

  const buildCreatePayload = () => {
    if (!singleActiveShift) return null
    // REV 2.3: payload TIDAK include shiftId - backend auto-resolve.
    // REV 2.10: map varian/paketChoices/preferences ke OrderItemInput.
    return {
      orderType: cart.orderType,
      tableNumber: cart.orderType === 'dineIn' && cart.tableNumber ? cart.tableNumber : undefined,
      items: cart.items.map((cartItem) => ({
        menuId: cartItem.menuId,
        qty: cartItem.qty,
        subOptionsSelected: cartItem.subOptionsSelected ?? undefined,
        notes: cartItem.notes || undefined,
        variantId: cartItem.variantId ?? undefined,
        paketChoices:
          cartItem.paketChoices && Object.keys(cartItem.paketChoices).length > 0
            ? cartItem.paketChoices
            : undefined,
        preferences:
          cartItem.preferences && cartItem.preferences.length > 0 ? cartItem.preferences : undefined,
      })),
    }
  }

  const handleSubmit = () => {
    const payload = buildCreatePayload()
    if (!payload) return
    createMutation.mutate(payload)
  }

  const handleSubmitAndPay = () => {
    const payload = buildCreatePayload()
    if (!payload) return
    createMutation.mutate(payload, {
      onSuccess: (transaction: Transaction) => {
        toast.success(`Tx #${transaction.id} dibuat - lanjut bayar`)
        invalidateAfterOrderChange()
        // REV 2.5: buka PaymentModal dengan Tx baru. PaymentModal owns sisa flow.
        setPaymentTransactionId(transaction.id)
        setPaymentTableNumber(transaction.tableNumber)
      },
    })
  }

  // REV 2.4: view mode -> "Tambah Pesanan". Cart items TIDAK di-clear (build-then-assign).
  const handleAddPesanan = () => {
    setInputMode(true)
  }

  // REV 2.4: addPesanan mode -> "Batal". Clear items + balik ke read-only.
  const handleCancelInput = () => {
    cart.clearItems()
    setInputMode(false)
  }

  // REV 2.5: dine-in "Bayar (Semua)". TIDAK merge di sini - cuma resolve target Tx +
  // kumpulkan kandidat ID untuk picker di PaymentModal. Merge terjadi atomik di dalam
  // PaymentModal pas user confirm addPayment (kalau cancel -> no merge -> no stuck).
  const handlePayTable = () => {
    if (activeOrders.length === 0) return
    const sorted = [...activeOrders].sort((orderA, orderB) => orderA.createdAt.localeCompare(orderB.createdAt))
    const target = sorted[0]!
    const candidates = sorted.slice(1).map((order) => order.id)
    setPaymentTransactionId(target.id)
    setPaymentTableNumber(target.tableNumber)
    setPaymentCandidates(candidates)
  }

  // REV 2.5: per-Tx Bayar - single Tx, tanpa merge. Dipakai takeaway pay + per-Pesanan
  // dineIn pay. paymentCandidates kosong -> PaymentModal tidak render picker.
  const handlePayOrder = (transaction: Transaction) => {
    setPaymentTransactionId(transaction.id)
    setPaymentTableNumber(transaction.tableNumber)
    setPaymentCandidates([])
  }

  // REV 2.4: hapus item dari Pesanan open (confirm dulu). Backend reverse stock + audit.
  const handleDeleteItem = async (transactionId: number, itemId: number, itemLabel: string) => {
    const confirmed = await confirm({
      title: 'Hapus item ini?',
      description: `"${itemLabel}" akan dihapus dari Pesanan. Aksi ini tidak bisa di-undo.`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      tone: 'danger',
    })
    if (!confirmed) return
    deleteItemMutation.mutate({ transactionId, itemId })
  }

  // REV 2.4: update qty item - tanpa confirm (tombol +/- sudah obvious).
  const handleUpdateItemQty = (transactionId: number, itemId: number, newQty: number) => {
    if (newQty < 1) return // safety; UI sudah disable saat qty=1
    updateItemMutation.mutate({ transactionId, itemId, qty: newQty })
  }

  // REV 2.4: update notes item - string kosong = clear notes (jadi null di backend).
  const handleUpdateItemNotes = (transactionId: number, itemId: number, newNotes: string) => {
    updateItemMutation.mutate({ transactionId, itemId, notes: newNotes.trim() })
  }

  // REV 2.14: buka VariantPickerModal pre-filled untuk item Pesanan terbuka.
  const handleEditVariant = (transactionId: number, itemId: number) => {
    const order = activeOrders.find((candidate) => candidate.id === transactionId)
    const item = order?.items.find((candidate) => candidate.id === itemId)
    if (!item) {
      toast.error('Item tidak ditemukan')
      return
    }
    const menu = menus.find((candidate) => candidate.id === item.menuId)
    if (!menu) {
      toast.error('Menu untuk item ini tidak tersedia (mungkin nonaktif)')
      return
    }
    setVariantEdit({ transactionId, itemId, menu, item })
  }

  // REV 2.14: konfirmasi VariantPickerModal mode edit -> jalankan changeVariantMutation.
  const handleChangeVariant = (result: VariantPickResult) => {
    if (!variantEdit) return
    changeVariantMutation.mutate({
      transactionId: variantEdit.transactionId,
      itemId: variantEdit.itemId,
      variantId: result.variantId ?? null,
      paketChoices: result.paketChoices ?? undefined,
      preferences: result.preferences ?? undefined,
    })
  }

  // REV 2.5: dipanggil PaymentModal saat Tx fully paid. Cleanup state UI + cart.
  const handlePaymentSuccess = () => {
    cart.clearItems()
    setPaymentTransactionId(null)
    setPaymentTableNumber(null)
    setPaymentCandidates([])
    setShowMobileCart(false)
    setInputMode(false)
  }

  // OpenShiftDialog sukses -> tutup dialog + refresh daftar shift aktif.
  const handleOpenShiftSuccess = () => {
    setShowOpenShiftDialog(false)
    queryClient.invalidateQueries({ queryKey: queryKeys.activeShifts })
  }

  const totalItems = cartItemCount(cart.items)
  // REV 2.12: shift tunggal yang aktif tapi sudah basi -> blok input, arahkan tutup.
  const overdueShift = activeShifts.find((shift) => shift.isOverdue) ?? null

  return {
    // router & info
    navigate,
    user,
    singleActiveShift,
    // status shift / gate render
    shiftLoading,
    activeShifts,
    overdueShift,
    // data utama untuk View
    menus,
    menusLoading,
    activeOrders,
    openTakeaways,
    occupiedTableNumbers,
    isViewMode,
    totalItems,
    // status mutation (loading flags untuk View)
    isCreating: createMutation.isPending,
    isDeletingItem: deleteItemMutation.isPending,
    isUpdatingItem: updateItemMutation.isPending,
    // state modal/UI yang dibaca + diubah View
    showMobileCart,
    setShowMobileCart,
    pickerMenu,
    setPickerMenu,
    showOpenShiftDialog,
    setShowOpenShiftDialog,
    variantEdit,
    setVariantEdit,
    paymentTransactionId,
    paymentTableNumber,
    paymentCandidates,
    setPaymentTransactionId,
    setPaymentTableNumber,
    setPaymentCandidates,
    // aksi (View tidak memanggil mutation/queryClient langsung)
    handleMenuClick,
    handlePickerConfirm,
    handleSubmit,
    handleSubmitAndPay,
    handleAddPesanan,
    handleCancelInput,
    handlePayTable,
    handlePayOrder,
    handleDeleteItem,
    handleUpdateItemQty,
    handleUpdateItemNotes,
    handleEditVariant,
    handleChangeVariant,
    handlePaymentSuccess,
    handleOpenShiftSuccess,
  }
}
