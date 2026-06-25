// ============================================================
// useHistoryData — "otak" halaman Riwayat Transaksi
// ============================================================
// Halaman Riwayat (HistoryPage) cukup memanggil useHistoryData() lalu menampilkan.
// Semua urusan "ambil data + ubah data + filter" dikumpulkan di sini supaya View
// (JSX) tinggal merakit tampilan — sama seperti usePosData untuk POS.
//
// Isi file dibagi jadi beberapa bagian (cari tulisan "BAGIAN ..."):
//   BAGIAN 1 — Pengaturan filter (tanggal, status, tipe) + baris yang sedang dibuka
//   BAGIAN 2 — Ambil data dari server (daftar transaksi + master metode bayar)
//   BAGIAN 3 — Hitungan turunan (label metode, kelompok pesanan gabungan, total)
//   BAGIAN 4 — Aksi: batalkan transaksi, buka pembayaran lewat Riwayat
//   BAGIAN 5 — Kirim semua ke tampilan
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { transactionService } from '@/services/transactionService'
import { paymentMethodService } from '@/services/paymentMethodService'
import { localISODate, templateRange, type DateRangeTemplateKey } from '@/lib/dateRange'
import { DATE_RANGE_TEMPLATES } from '@/lib/dateRange'
import type { TransactionStatus, OrderType, Transaction } from '@/types'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'

export function useHistoryData() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()

  // ============================================================
  // BAGIAN 1 — Pengaturan filter + baris yang sedang dibuka
  // Nilai awal bisa diisi dari alamat (?date=...&status=...) saat halaman dibuka
  // lewat tautan dari tutup-shift. Setelah itu kasir bebas mengubahnya.
  // ============================================================
  const [searchParams] = useSearchParams()
  const today = localISODate(new Date())

  // Filter berupa RENTANG tanggal. Default = 1 minggu terakhir. Kalau halaman dibuka
  // lewat tautan ?date=X (mis. dari tutup shift), tanggal itu mengisi kedua ujung
  // supaya mendarat tepat di hari yang dimaksud.
  const defaultRange = templateRange('week')
  const presetDate = searchParams.get('date')
  const [fromDate, setFromDate] = useState(presetDate || defaultRange.from)
  const [toDate, setToDate] = useState(presetDate || defaultRange.to)
  const [filterStatus, setFilterStatus] = useState<TransactionStatus | 'all'>(() => {
    const status = searchParams.get('status')
    if (status === 'open' || status === 'paid' || status === 'void') {
      return status
    }
    return 'open'
  })
  const [filterOrderType, setFilterOrderType] = useState<OrderType | 'all'>('all')

  // Baris transaksi yang sedang dibuka (boleh beberapa sekaligus, mis. untuk
  // membandingkan pesanan gabungan dengan asalnya).
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set())
  const isExpanded = (transactionId: number) => expandedIds.has(transactionId)
  const toggleExpanded = (transactionId: number) =>
    setExpandedIds((previousIds) => {
      const nextIds = new Set(previousIds)
      if (nextIds.has(transactionId)) {
        nextIds.delete(transactionId)
      } else {
        nextIds.add(transactionId)
      }
      return nextIds
    })

  // Transaksi yang sedang dibayar lewat Riwayat (membuka PaymentModal). null = tertutup.
  const [payTransaction, setPayTransaction] = useState<Transaction | null>(null)

  // ============================================================
  // BAGIAN 2 — Ambil data dari server
  // ============================================================

  // Daftar transaksi sesuai filter. 'always' memaksa muat ulang tiap halaman dibuka
  // supaya status (mis. baru dibayar di POS) tidak tampil basi.
  // [transactions.service.ts listTransactions]
  //   SELECT t.*, u.name AS created_by_name, c.name AS shift_cashier_name
  //   FROM transactions t
  //   JOIN users u ON u.id = t.created_by_id            -- yang input order
  //   JOIN shifts sh ON sh.id = t.shift_id
  //   JOIN users c ON c.id = sh.cashier_id              -- kasir pemilik shift
  //   WHERE t.created_at >= :from AND t.created_at < :to+1hari
  //     AND t.status = :status  AND t.order_type = :tipe   -- keduanya opsional
  //   ORDER BY t.created_at DESC;
  //   -- item (+ nama menu) & pembayaran tiap transaksi (relasi):
  //   SELECT ti.*, m.name AS menu_name FROM transaction_items ti JOIN menus m ON m.id = ti.menu_id WHERE ti.transaction_id = :id;
  //   SELECT * FROM transaction_payments WHERE transaction_id = :id;
  const { data: transactions = [], isLoading } = useQuery({
    queryKey: ['transactions', fromDate, toDate, filterStatus, filterOrderType],
    queryFn: () =>
      transactionService.list({
        fromDate,
        toDate,
        status: filterStatus === 'all' ? undefined : filterStatus,
        orderType: filterOrderType === 'all' ? undefined : filterOrderType,
      }),
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  })

  // Master metode pembayaran (untuk menerjemahkan kode → label, mis. 'qris' → 'QRIS').
  // [paymentMethod.service.ts list]  SELECT * FROM payment_methods WHERE is_active = 1 ORDER BY display_order;
  const { data: paymentMethods = [] } = useQuery({
    queryKey: ['paymentMethods', 'active'],
    queryFn: () => paymentMethodService.list(false),
    staleTime: 5 * 60_000,
  })

  // ============================================================
  // BAGIAN 3 — Hitungan turunan
  // ============================================================

  // Cari label metode dari kodenya. Kalau metode sudah dihapus dari master, pakai
  // kode huruf besar supaya transaksi lama tetap terbaca.
  const methodLabelByCode = useMemo(() => {
    const map = new Map<string, string>()
    for (const paymentMethod of paymentMethods) {
      map.set(paymentMethod.code, paymentMethod.label)
    }
    return map
  }, [paymentMethods])
  const labelForMethod = (code: string): string => methodLabelByCode.get(code) ?? code.toUpperCase()

  // Untuk tiap pesanan "tujuan gabungan", kumpulkan pesanan-pesanan asal yang digabung
  // ke dalamnya (supaya detailnya bisa menampilkan item dari tiap meja yang digabung).
  const mergedSourcesByTargetId = useMemo(() => {
    const map = new Map<number, Transaction[]>()
    for (const transaction of transactions) {
      if (transaction.mergedIntoId !== null) {
        const sourceList = map.get(transaction.mergedIntoId) ?? []
        sourceList.push(transaction)
        map.set(transaction.mergedIntoId, sourceList)
      }
    }
    return map
  }, [transactions])
  const mergedSourcesFor = (transactionId: number): Transaction[] =>
    mergedSourcesByTargetId.get(transactionId) ?? []

  // Boleh tampilkan tombol "Gabung Meja Lain" saat bayar lewat Riwayat? HANYA kalau
  // pesanan yang dibayar: makan di tempat, masih punya meja, BELUM dicicil sama sekali,
  // dan dibuat HARI INI. Pembatasan "hari ini" penting karena jendela gabung
  // (CombineTableModal) cuma menampilkan meja yang terbuka hari ini — menggabung pesanan
  // nyangkut dari hari lalu ke meja hari ini akan mengacaukan rekonsiliasi kas. Aturan
  // ini menyamai POS (lihat planTablePayment di lib/payment.ts).
  const payAllowCombine =
    payTransaction !== null &&
    payTransaction.orderType === 'dineIn' &&
    payTransaction.tableNumber !== null &&
    payTransaction.payments.length === 0 &&
    localISODate(new Date(payTransaction.createdAt)) === today

  // Total uang yang benar-benar masuk (hanya yang berstatus dibayar).
  const totalRevenue = transactions
    .filter((transaction) => transaction.status === 'paid')
    .reduce((sum, transaction) => sum + transaction.total, 0)

  // Pilih rentang cepat (chip). Mengisi tanggal Dari & Sampai sekaligus.
  const applyTemplate = (key: DateRangeTemplateKey) => {
    const range = templateRange(key)
    setFromDate(range.from)
    setToDate(range.to)
  }

  // Chip rentang mana yang pas dengan tanggal aktif (untuk disorot). null = manual.
  const activeTemplate =
    DATE_RANGE_TEMPLATES.find((template) => {
      const range = templateRange(template.key)
      return range.from === fromDate && range.to === toDate
    })?.key ?? null

  // Berapa filter yang sedang aktif (selain default) — untuk angka di tombol Filter HP.
  const isDefaultRange = fromDate === today && toDate === today
  const activeFilterCount =
    (filterStatus !== 'all' ? 1 : 0) + (filterOrderType !== 'all' ? 1 : 0) + (!isDefaultRange ? 1 : 0)

  const resetFilter = () => {
    setFilterStatus('all')
    setFilterOrderType('all')
    setFromDate(today)
    setToDate(today)
  }

  // ============================================================
  // BAGIAN 4 — Aksi (ubah data / buka pembayaran)
  // ============================================================

  // [voidTransaction] UPDATE transactions SET status='void', voided_at=NOW() WHERE id=:id;
  //   + kembalikan stok tiap item (UPDATE portion_stocks + INSERT portion_movements 'refund_void').  detail: QUERY-DATABASE.md
  const voidMutation = useMutation({
    mutationFn: (transactionId: number) => transactionService.void(transactionId),
    onSuccess: () => {
      toast.success('Transaksi dibatalkan (stok dikembalikan)')
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // Batalkan satu transaksi (tanya dulu). Stok dikembalikan otomatis oleh server.
  const handleVoid = async (transaction: Transaction) => {
    if (transaction.status === 'void') {
      toast.info(`Tx #${transaction.id} sudah void`)
      return
    }
    const confirmed = await confirm({
      title: `Batalkan transaksi #${transaction.id}?`,
      description:
        'Stok akan dikembalikan otomatis dan audit log tercatat. Tindakan tidak bisa di-undo.',
      confirmText: 'Ya, Batalkan',
      tone: 'danger',
    })
    if (!confirmed) {
      return
    }
    voidMutation.mutate(transaction.id)
  }

  // Buka satu transaksi terkait (mis. pesanan asal sebuah gabungan) lalu gulir ke sana.
  const handleScrollToTx = (transactionId: number) => {
    setExpandedIds((previousIds) => {
      const nextIds = new Set(previousIds)
      nextIds.add(transactionId)
      return nextIds
    })
    requestAnimationFrame(() => {
      const node = document.querySelector(`[data-tx-row="${transactionId}"]`)
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    })
  }

  // Setelah pembayaran lewat Riwayat sukses: tutup modal + muat ulang daftar.
  const handlePaymentSuccess = () => {
    setPayTransaction(null)
    queryClient.invalidateQueries({ queryKey: ['transactions'] })
  }

  // ============================================================
  // BAGIAN 5 — Kirim semua ke tampilan
  // ============================================================
  return {
    // filter
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    filterStatus,
    setFilterStatus,
    filterOrderType,
    setFilterOrderType,
    applyTemplate,
    activeTemplate,
    activeFilterCount,
    resetFilter,
    // data
    transactions,
    isLoading,
    totalRevenue,
    // bantuan tampilan
    labelForMethod,
    mergedSourcesFor,
    isExpanded,
    toggleExpanded,
    handleScrollToTx,
    // aksi
    handleVoid,
    isVoiding: voidMutation.isPending,
    payTransaction,
    payAllowCombine,
    setPayTransaction,
    handlePaymentSuccess,
  }
}
