// ============================================================
// usePosData — "OTAK" halaman Kasir (POS)
// ============================================================
//
// Anggap file ini seperti manajer di belakang layar halaman Kasir.
// Tugasnya: mengambil data, menyimpan perubahan, dan menyiapkan semua
// yang dibutuhkan tampilan. Halaman (PosPage) tinggal memakai hasilnya —
// halaman tidak mengambil data atau menyimpan ke server sendiri.
//
// Isi file dibagi jadi beberapa bagian (cari tulisan "BAGIAN ..."):
//   BAGIAN 1 — Ingatan layar (hal yang bisa berubah saat dipakai)
//   BAGIAN 2 — Ambil data dari server
//   BAGIAN 3 — Status tiap meja (kosong / terisi / dibayar sebagian / digabung)
//   BAGIAN 4 — Mode tampilan (lagi melihat pesanan, atau lagi mengetik?)
//   BAGIAN 5 — Simpan perubahan ke server
//   BAGIAN 6 — Apa yang terjadi saat tombol diklik
//   BAGIAN 7 — Kirim semua ke tampilan
//
// Beberapa istilah yang sering muncul:
//   - "pesanan" / "transaksi" = satu bon/tagihan.
//   - "makan di tempat" (dineIn) pakai meja; "bungkus" (takeaway) tidak.
//   - "shift" = sesi kerja kasir (buka kas sampai tutup kas).

import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { transactionService } from '@/services/transactionService'
import { useCartStore, cartItemCount } from '@/stores/cartStore'
import { resolveStockUsage } from '@/lib/stock'
import { useStock } from '@/hooks/useStock'
import { useShift } from '@/hooks/useShift'
import { deriveTableStatus } from '@/lib/tableStatus'
import { planTablePayment } from '@/lib/payment'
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

  // ============================================================
  // BAGIAN 1 — Ingatan layar
  // Hal-hal yang bisa berubah selama halaman dipakai. Begitu salah
  // satunya berubah, tampilan otomatis ikut menyesuaikan.
  // ============================================================

  // Apakah keranjang sedang ditampilkan di layar HP (tampilan kecil).
  const [showMobileCart, setShowMobileCart] = useState(false)
  // Menu yang sedang dipilih di jendela varian/paket (mis. Ayam: Dada/Paha).
  // null = tidak ada jendela yang terbuka.
  const [pickerMenu, setPickerMenu] = useState<Menu | null>(null)
  // Apakah jendela "Buka Shift" sedang terbuka.
  const [showOpenShiftDialog, setShowOpenShiftDialog] = useState(false)
  // Mode keranjang: true = sedang mengetik pesanan baru; false = cuma melihat
  // pesanan yang sudah ada di meja.
  const [inputMode, setInputMode] = useState(false)
  // Data untuk jendela Pembayaran. Saat kasir menekan "Bayar", tiga hal ini diisi
  // lalu jendela Pembayaran terbuka dan mengurus sisanya.
  //   - paymentTransactionId : pesanan mana yang dibayar
  //   - paymentTableNumber   : meja berapa
  //   - paymentCandidates    : pesanan lain di meja yang ikut digabung & dibayar bersama
  //   - paymentAllowCombine  : boleh tampilkan tombol "Gabung Meja Lain"? Hanya true
  //     saat bayar 1 meja PENUH (tombol Bayar meja). Saat "Bayar Pesanan ini saja"
  //     -> false, karena gabung itu urusan antar-meja, bukan antar-pesanan satu meja.
  const [paymentTransactionId, setPaymentTransactionId] = useState<number | null>(null)
  const [paymentTableNumber, setPaymentTableNumber] = useState<number | null>(null)
  const [paymentCandidates, setPaymentCandidates] = useState<number[]>([])
  const [paymentAllowCombine, setPaymentAllowCombine] = useState(false)

  // Item pesanan yang sedang diganti variannya (mis. dari Dada ke Paha). Ini
  // mengontrol jendela varian versi "edit" yang sudah terisi pilihan lamanya.
  // null = tidak sedang mengedit.
  const [variantEdit, setVariantEdit] = useState<{
    transactionId: number
    itemId: number
    menu: Menu
    item: TransactionItem
  } | null>(null)

  const cart = useCartStore()
  // Penghubung stok: sisa stok + apakah sudah mentok, sudah memperhitungkan isi keranjang.
  const stock = useStock()

  // Kalau halaman dibuka lewat alamat /pos/5, otomatis pilih Meja 5 + mode makan di tempat.
  useEffect(() => {
    if (urlTable) {
      const parsedTableNumber = Number(urlTable)
      if (Number.isInteger(parsedTableNumber) && parsedTableNumber >= 1 && parsedTableNumber <= 9) {
        cart.setOrderType('dineIn')
        cart.setTableNumber(parsedTableNumber)
      }
    }
  }, [urlTable])

  // Saat ganti meja atau ganti jenis pesanan: kalau keranjang kosong, kembali ke mode
  // "lihat". Kalau keranjang masih ada isinya (kasir lagi menyusun pesanan), jangan diutak-atik.
  useEffect(() => {
    if (cart.items.length === 0) {
      setInputMode(false)
    }
  }, [cart.tableNumber, cart.orderType])

  // ============================================================
  // BAGIAN 2 — Ambil data dari server
  // Data ini menyegarkan diri otomatis (beberapa diperiksa ulang tiap
  // beberapa detik) supaya layar selalu menampilkan yang terbaru.
  // ============================================================

  // Mengambil daftar menu yang aktif dengan stoknya
  const { data: menus = [], isLoading: menusLoading } = useQuery({
    queryKey: queryKeys.menusPos,// label cache (dipakai lagi saat invalidate, line 214)
    queryFn: () =>
      menuService.list({         // → GET /api/menus
        activeOnly: true,
        includeStock: true,      // tiap menu bawa portionStock.currentQty (stok DB)
        includePopularity: true, // tiap menu bawa salesCount (urutan laris)
      }),
  })

  // Info shift dari satu connector (useShift) - tidak query getActiveShifts sendiri.
  // Lihat hooks/useShift.ts. overdueShift dipakai untuk memblok input + arahkan tutup.
  const { activeShifts, isLoading: shiftLoading, singleActiveShift, overdueShift } = useShift()

  // Pesanan yang masih berjalan di meja yang sedang dipilih (hanya untuk makan di tempat).
  const { data: activeOrders = [] } = useQuery({
    queryKey: queryKeys.transactions.byTable(cart.tableNumber),
    queryFn: () => transactionService.listByTable(cart.tableNumber!, 'open'),
    enabled: cart.orderType === 'dineIn' && cart.tableNumber !== null,
  })

  // Pesanan bungkus yang masih berjalan. Tiap bungkus = pesanan sendiri.
  const { data: openTakeaways = [] } = useQuery({
    queryKey: queryKeys.transactions.openTakeaway,
    queryFn: () =>
      transactionService.list({
        status: 'open',
        orderType: 'takeaway',
      }),
    enabled: cart.orderType === 'takeaway',
  })

  // Semua pesanan makan-di-tempat yang masih berjalan hari ini (semua meja). Dipakai
  // untuk menandai status tiap meja di pemilih meja. (Pakai data yang sama dengan
  // halaman Status Meja supaya tidak ambil dua kali.)
  const today = new Date().toISOString().substring(0, 10)
  const { data: openDineInToday = [] } = useQuery({
    queryKey: queryKeys.transactions.openToday,
    queryFn: () =>
      transactionService.list({
        status: 'open',
        orderType: 'dineIn',
        date: today,
      }),
  })

  // ============================================================
  // BAGIAN 3 — Status tiap meja
  // Status meja tidak disimpan di mana-mana, tapi DIHITUNG dari daftar
  // pesanan di atas. Perhitungannya ditaruh di file terpisah biar rapi.
  // Penjelasan lengkap: docs/penjelasan-kode/ALUR-CART-PEMBAYARAN.md
  // ============================================================

  // Sekali hitung, langsung dapat semua penanda meja: mana yang terisi, mana yang
  // baru dibayar sebagian, mana yang sudah digabung ke meja lain, dll.
  // selectedTableNumber = meja yang sedang dipilih (null kalau lagi pesanan bungkus).
  const {
    occupiedTableNumbers,
    partialPaidTableNumbers,
    mergedAwayTableNumbers,
    mergedTargetTableNumbers,
    mergedAwayOrders,
    isSelectedTableMergedAway,
    mergedTargetTableNumber,
    mergedInGroups,
    tableOrders,
    tableLevelPartiallyPaid,
  } = deriveTableStatus({
    openDineInToday,
    activeOrders,
    selectedTableNumber: cart.orderType === 'dineIn' ? cart.tableNumber : null,
  })

  // Apakah meja yang sedang dipilih sudah dibayar sebagian? Kalau ya, meja DIKUNCI:
  // tidak boleh tambah/ubah pesanan, hanya boleh melanjutkan pembayaran sampai lunas.
  const isSelectedTablePartiallyPaid = activeOrders.some((order) => order.payments.length > 0)

  // ============================================================
  // BAGIAN 4 — Mode tampilan
  // Menentukan keranjang menampilkan apa: daftar pesanan yang sudah ada
  // (mode "lihat"), atau form untuk mengetik pesanan baru (mode "input").
  // ============================================================

  // Mode "lihat" makan di tempat: ada meja dipilih + ada pesanannya + tidak sedang mengetik.
  const isDineInViewMode =
    cart.orderType === 'dineIn' && cart.tableNumber !== null && activeOrders.length > 0 && !inputMode
  // Mode "lihat" bungkus: ada pesanan bungkus + tidak sedang mengetik.
  const isTakeawayViewMode =
    cart.orderType === 'takeaway' && openTakeaways.length > 0 && !inputMode
  // Sedang mode "lihat" (salah satu dari dua di atas).
  const isViewMode = isDineInViewMode || isTakeawayViewMode

  // ============================================================
  // BAGIAN 5 — Simpan perubahan ke server
  // Tiap aksi yang mengubah data (buat / hapus / ubah pesanan) dikirim
  // ke server di sini, lalu data di layar diminta menyegarkan diri.
  // ============================================================

  // Setelah pesanan dibuat/diubah/dihapus, minta data-data ini diambil ulang dari server
  // supaya layar tidak menampilkan angka lama. Dikumpulkan di satu tempat biar tidak ada
  // yang kelupaan disegarkan (ini dulu sumber bug "angka tidak update").
  const invalidateAfterOrderChange = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
    queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
    // Penjualan/void mengurangi/mengembalikan stok porsi → halaman Stok (kalau sedang
    // terbuka) ikut disegarkan biar angkanya tidak ketinggalan.
    queryClient.invalidateQueries({ queryKey: queryKeys.portionStocks })
  }

  // Simpan pesanan baru ke server.
  const createMutation = useMutation({
    mutationFn: transactionService.create,
    onSuccess: (transaction) => {
      toast.success(`Tx #${transaction.id} disimpan`)
      invalidateAfterOrderChange()
      // Kosongkan isi keranjang saja (meja & jenis pesanan tetap) supaya layar otomatis
      // pindah ke mode "lihat" begitu pesanan baru muncul.
      cart.clearItems()
      setInputMode(false)
      setShowMobileCart(false)
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Gagal membuat transaksi')
      // Kalau gagal karena shift belum dibuka, segarkan info shift.
      if (/buka shift|shift kasir aktif/i.test(error.message)) {
        queryClient.invalidateQueries({ queryKey: queryKeys.activeShifts })
      }
    },
  })

  // Hapus satu item dari pesanan yang sudah ada.
  const deleteItemMutation = useMutation({
    mutationFn: (input: { transactionId: number; itemId: number }) =>
      transactionService.deleteItem(input.transactionId, input.itemId),
    onSuccess: () => {
      toast.success('Item dihapus')
      invalidateAfterOrderChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal hapus item'),
  })

  // Ubah jumlah atau catatan satu item pesanan. Server menyesuaikan stok otomatis.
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

  // Ganti varian/paket satu item (mis. Dada -> Paha). Server membalik stok yang lama
  // lalu memakai stok yang baru, dan harga ikut menyesuaikan.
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

  // Penjaga: meja yang sudah digabung ke meja lain tidak boleh ditambah pesanan
  // (tagihannya sudah pindah ke meja tujuan). Tampilkan peringatan lalu batalkan.
  // Mengembalikan true kalau aksi ditolak.
  const rejectIfMergedAway = (): boolean => {
    if (isSelectedTableMergedAway) {
      toast.error(
        `Meja ${cart.tableNumber} sudah digabung ke Meja ${mergedTargetTableNumber ?? 'lain'}. tidak dapat menambah pesanan.`,
      )
      return true
    }
    return false
  }

  // Lepaskan pesanan-pesanan satu meja dari gabungan (dipanggil dari meja tujuan).
  // Hanya boleh selama belum ada pembayaran di meja tujuan. Setelah dilepas, pesanan
  // kembali berdiri sendiri di mejanya masing-masing.
  const unmergeTableMutation = useMutation({
    mutationFn: async (sourceOrderIds: number[]) => {
      for (const sourceOrderId of sourceOrderIds) {
        await transactionService.unmerge(sourceOrderId)
      }
    },
    onSuccess: () => {
      toast.success('Meja dilepas dari gabungan')
      invalidateAfterOrderChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal lepas gabungan'),
  })

  // Lepas satu meja sumber dari gabungan.
  const handleUnmergeTable = (orders: Transaction[]) => {
    unmergeTableMutation.mutate(orders.map((order) => order.id))
  }

  // Penjaga: meja yang sudah dibayar sebagian terkunci — tidak boleh tambah/ubah
  // pesanan. Mengembalikan true kalau aksi ditolak.
  const rejectIfTablePartiallyPaid = (): boolean => {
    if (isSelectedTablePartiallyPaid) {
      toast.error(`Meja ${cart.tableNumber} sudah melakukan bayar sebagian. Selesaikan pembayarannya dulu sebelum menambah pesanan.`)
      return true
    }
    return false
  }

  // ============================================================
  // BAGIAN 6 — Apa yang terjadi saat tombol diklik
  // Tiap fungsi "handle..." dipanggil dari satu tombol/aksi di layar.
  // Polanya selalu sama: cek dulu kalau perlu -> ubah ingatan layar ATAU
  // kirim ke server -> selesai.
  // ============================================================

  // Klik kartu menu. Menu varian/paket -> buka jendela pilihan dulu. Menu biasa ->
  // langsung masuk keranjang (kalau stok masih cukup).
  const handleMenuClick = (menu: Menu) => {
    if (rejectIfMergedAway()) return
    if (rejectIfTablePartiallyPaid()) return
    if (menu.kind === 'variant' || menu.kind === 'paket') {
      setPickerMenu(menu)
      return
    }
    const stockUsage = resolveStockUsage(menu)
    if (stock.isAtStockLimit(stockUsage)) {
      toast.error(`Stok ${menu.name} tidak cukup`)
      return
    }
    // Masukkan ke keranjang + langsung buka keranjang supaya kasir lihat.
    setInputMode(true)
    cart.addItem({
      menuId: menu.id,
      menuName: menu.name,
      price: menu.price,
      subOptionsSelected: null,
      stockUsage,
    })
  }

  // Setelah memilih varian/paket di jendela, masukkan ke keranjang.
  const handlePickerConfirm = (result: VariantPickResult) => {
    if (!pickerMenu) return
    if (rejectIfMergedAway()) return
    if (rejectIfTablePartiallyPaid()) return
    // Pastikan stok cukup sebelum masuk keranjang (stok sudah mengikuti varian terpilih).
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

  // Susun isi keranjang jadi bentuk yang dimengerti server (untuk membuat pesanan baru).
  // Mengembalikan null kalau shift belum dibuka (server yang mengisi shift-nya sendiri).
  const buildCreatePayload = () => {
    if (!singleActiveShift) return null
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

  // Tombol "Simpan": simpan pesanan tanpa langsung bayar.
  const handleSubmit = () => {
    const payload = buildCreatePayload()
    if (!payload) return
    createMutation.mutate(payload)
  }

  // Tombol "Simpan & Bayar": simpan pesanan lalu langsung buka jendela Pembayaran.
  const handleSubmitAndPay = () => {
    const payload = buildCreatePayload()
    if (!payload) return
    createMutation.mutate(payload, {
      onSuccess: (transaction: Transaction) => {
        toast.success(`Tx #${transaction.id} dibuat - lanjut bayar`)
        invalidateAfterOrderChange()
        // Buka jendela Pembayaran untuk pesanan yang baru dibuat. Bayar satu pesanan
        // baru saja -> tidak menampilkan tombol Gabung Meja.
        setPaymentTransactionId(transaction.id)
        setPaymentTableNumber(transaction.tableNumber)
        setPaymentAllowCombine(false)
      },
    })
  }

  // Tombol "Tambah Pesanan" (saat sedang melihat pesanan meja): pindah ke mode input.
  // Isi keranjang TIDAK dihapus (boleh disusun dulu baru ditempel ke meja).
  const handleAddPesanan = () => {
    if (rejectIfTablePartiallyPaid()) return
    setInputMode(true)
  }

  // Tombol "Batal": buang isi keranjang + kembali ke mode lihat.
  const handleCancelInput = () => {
    cart.clearItems()
    setInputMode(false)
  }

  // Tombol "Bayar (Semua)" untuk makan di tempat. Aturan "pesanan mana yang jadi induk,
  // mana yang ikut digabung, boleh-tidaknya tombol Gabung Meja Lain" dihitung oleh
  // planTablePayment (lib/payment.ts) supaya logikanya satu tempat + gampang dites.
  // Catatan: di sini BELUM ada yang digabung — penggabungan baru terjadi saat kasir
  // benar-benar menekan bayar di jendela. Jadi kalau batal, tidak ada yang nyangkut.
  const handlePayTable = () => {
    const plan = planTablePayment(activeOrders)
    if (plan === null) return // meja kosong, tidak ada yang dibayar
    setPaymentTransactionId(plan.targetTransactionId)
    setPaymentTableNumber(plan.targetTableNumber)
    setPaymentCandidates(plan.candidateSourceIds)
    setPaymentAllowCombine(plan.allowCombine)
  }

  // Bayar satu pesanan saja (tanpa gabung). Dipakai untuk bungkus + bayar per-pesanan
  // di meja. Karena tidak ada kandidat, jendela Pembayaran tidak menampilkan pemilih.
  const handlePayOrder = (transaction: Transaction) => {
    setPaymentTransactionId(transaction.id)
    setPaymentTableNumber(transaction.tableNumber)
    setPaymentCandidates([])
    // Bayar satu pesanan saja -> tombol Gabung Meja disembunyikan.
    setPaymentAllowCombine(false)
  }

  // Meja yang sudah digabung ke meja lain: tombol Bayar tidak membuka jendela di sini,
  // cukup pindah ke meja tujuan. Pembayaran (termasuk pesanan meja ini) dilakukan di
  // sana — supaya satu tempat + riwayatnya tampil lengkap.
  //
  // Pindah meja pakai setTableNumber (lewat state) — SAMA seperti pemilih meja di cart.
  // Dulu pakai navigate('/pos/<n>'); masalahnya kalau URL kebetulan sudah di /pos/<n>
  // (mis. sisa navigate sebelumnya, padahal meja dipindah lewat state), navigate ke
  // alamat yang sama dianggap "tak berubah" → tombol mental & meja tak pindah.
  const handlePayMergedTarget = () => {
    if (mergedTargetTableNumber === null) return
    cart.setOrderType('dineIn')
    cart.setTableNumber(mergedTargetTableNumber)
  }

  // Hapus item dari pesanan (tanya dulu lewat konfirmasi). Server membalik stoknya.
  const handleDeleteItem = async (transactionId: number, itemId: number, itemLabel: string) => {
    const confirmed = await confirm({
      title: 'Hapus item ini?',
      description: `"${itemLabel}" akan dihapus dari Pesanan. Aksi ini tidak bisa di-undo.`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      tone: 'danger',
    })
    if (!confirmed) return
    deleteItemMutation.mutate({
      transactionId,
      itemId,
    })
  }

  // Ubah jumlah item (tombol +/-). Tanpa konfirmasi karena sudah jelas.
  const handleUpdateItemQty = (transactionId: number, itemId: number, newQty: number) => {
    if (newQty < 1) return // pengaman; tombol sudah dimatikan saat jumlah = 1
    updateItemMutation.mutate({
      transactionId,
      itemId,
      qty: newQty,
    })
  }

  // Ubah catatan item. Catatan kosong = hapus catatan.
  const handleUpdateItemNotes = (transactionId: number, itemId: number, newNotes: string) => {
    updateItemMutation.mutate({
      transactionId,
      itemId,
      notes: newNotes.trim(),
    })
  }

  // Buka jendela varian versi "edit" untuk satu item pesanan, sudah terisi pilihan lamanya.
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
    setVariantEdit({
      transactionId,
      itemId,
      menu,
      item,
    })
  }

  // Setelah memilih varian baru di jendela edit, kirim perubahannya ke server.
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

  // Dipanggil saat pembayaran sudah lunas: bersihkan keranjang + tutup semua jendela/mode.
  const handlePaymentSuccess = () => {
    cart.clearItems()
    setPaymentTransactionId(null)
    setPaymentTableNumber(null)
    setPaymentCandidates([])
    setPaymentAllowCombine(false)
    setShowMobileCart(false)
    setInputMode(false)
  }

  // Setelah berhasil buka shift: tutup jendelanya + segarkan info shift.
  const handleOpenShiftSuccess = () => {
    setShowOpenShiftDialog(false)
    queryClient.invalidateQueries({ queryKey: queryKeys.activeShifts })
  }

  // Jumlah seluruh item di keranjang (untuk badge angka).
  const totalItems = cartItemCount(cart.items)

  // ============================================================
  // BAGIAN 7 — Kirim semua ke tampilan
  // Semua data + aksi di atas diserahkan ke halaman (PosPage) supaya bisa
  // ditampilkan. Halaman tidak menghitung apa pun sendiri — tinggal pakai.
  // ============================================================

  return {
    // navigasi & info pengguna
    navigate,
    user,
    singleActiveShift,
    // status shift
    shiftLoading,
    activeShifts,
    overdueShift,
    // data utama untuk ditampilkan
    menus,
    menusLoading,
    activeOrders,
    // Daftar pesanan meja yang sudah menyatu (berdiri-sendiri + se-meja yang digabung)
    // untuk ditampilkan sebagai Pesanan #1, #2. activeOrders tetap dikirim untuk hitungan
    // lain (mis. cek meja terisi).
    tableOrders,
    tableLevelPartiallyPaid,
    openTakeaways,
    occupiedTableNumbers,
    partialPaidTableNumbers,
    mergedAwayTableNumbers,
    mergedTargetTableNumbers,
    isSelectedTableMergedAway,
    mergedAwayOrders,
    mergedTargetTableNumber,
    mergedInGroups,
    isViewMode,
    totalItems,
    // penanda "sedang memproses" (untuk menonaktifkan tombol sementara)
    isCreating: createMutation.isPending,
    isDeletingItem: deleteItemMutation.isPending,
    isUpdatingItem: updateItemMutation.isPending,
    // ingatan layar yang dibaca & diubah oleh tampilan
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
    paymentAllowCombine,
    setPaymentTransactionId,
    setPaymentTableNumber,
    setPaymentCandidates,
    setPaymentAllowCombine,
    // aksi tombol (tampilan memanggil ini, tidak menyentuh server langsung)
    handleMenuClick,
    handlePickerConfirm,
    handleSubmit,
    handleSubmitAndPay,
    handleAddPesanan,
    handleCancelInput,
    handlePayTable,
    handlePayOrder,
    handlePayMergedTarget,
    handleUnmergeTable,
    isUnmergingTable: unmergeTableMutation.isPending,
    handleDeleteItem,
    handleUpdateItemQty,
    handleUpdateItemNotes,
    handleEditVariant,
    handleChangeVariant,
    handlePaymentSuccess,
    handleOpenShiftSuccess,
  }
}
