// ============================================================
// usePaymentFlow — "OTAK" jendela Pembayaran
// ============================================================
//
// Sama seperti usePosData untuk halaman Kasir, file ini adalah manajer di
// belakang layar jendela Pembayaran: ambil data, hitung total, simpan
// pembayaran ke server. Jendela (PaymentModal) tinggal menampilkan.
// Dipakai di halaman Kasir maupun Riwayat, makanya ditaruh di folder hooks/.
//
// Dua cara bayar:
//   - "Bayar Penuh" (single) : lunas sekali jalan.
//   - "Bayar Sebagian" (split): dicicil beberapa kali / beberapa metode.
//     Begitu ada 1 cicilan masuk, otomatis terkunci ke mode sebagian.
//
// Diskon: hanya boleh diisi di pembayaran PERTAMA, setelah itu terkunci.
//
// "Subtotal gabungan": kalau beberapa pesanan digabung dan dibayar bersama,
// subtotalnya dijumlah dari semua pesanan itu.
//
// Bagian-bagiannya (cari tulisan "BAGIAN ..."):
//   BAGIAN 1 — Ambil data dari server
//   BAGIAN 2 — Ingatan form
//   BAGIAN 3 — Hitungan (total, sisa, kembalian)
//   BAGIAN 4 — Segarkan data setelah berubah
//   BAGIAN 5 — Aksi ke server
//   BAGIAN 6 — Apa yang terjadi saat tombol diklik
//   BAGIAN 7 — Kapan tombol dimatikan
//   BAGIAN 8 — Kirim semua ke tampilan

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { type PaymentMethod, type PaymentMethodView } from '@/types'
import { transactionService, type AddPaymentPayload } from '@/services/transactionService'
import { paymentMethodService } from '@/services/paymentMethodService'
import { settingsService } from '@/services/settingsService'
import { formatCurrency } from '@/lib/utils'
import { calculatePB1 } from '@/lib/decimal'
import { generateReceiptPdf } from '@/lib/receipt'
import { type ComboboxOption } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import { queryKeys } from '@/lib/queryKeys'

export type Mode = 'single' | 'split'

interface UsePaymentFlowParams {
  transactionId: number
  /** Meja berapa. null = pesanan bungkus (tombol Gabung Meja disembunyikan). */
  tableNumber: number | null
  /** Pesanan lain di meja yang sama yang bisa ikut digabung & dibayar bersama. */
  candidateSourceIds: number[]
  /** Boleh tampilkan tombol "Gabung Meja Lain"? Hanya saat bayar 1 meja penuh. */
  allowCombine?: boolean
}

export function usePaymentFlow({
  transactionId,
  tableNumber,
  candidateSourceIds,
  allowCombine = false,
}: UsePaymentFlowParams) {
  const toast = useToast()
  const queryClient = useQueryClient()

  // ============================================================
  // BAGIAN 1 — Ambil data dari server
  // ============================================================

  // Daftar metode pembayaran (tunai, QRIS, transfer, dll) yang diatur owner.
  // Jarang berubah, jadi disimpan 5 menit biar tidak diambil ulang terus.
  const methodsQuery = useQuery({
    queryKey: queryKeys.paymentMethodsActive,
    queryFn: () => paymentMethodService.list(false),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })

  // Pengaturan toko: pajak PB1 (on/off + tarif) + identitas resto untuk struk.
  const { data: appSettings } = useQuery({
    queryKey: queryKeys.appSettings,
    queryFn: settingsService.get,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })
  // Pajak PB1 ditambahkan ke tagihan pelanggan HANYA kalau aktif DAN memang dibebankan
  // ke pelanggan. Kalau ditanggung resto -> tarifnya dianggap 0. (Harus sama persis
  // dengan hitungan server; kalau beda, pembayaran ditolak.)
  const taxRate =
    appSettings?.taxEnabled && appSettings.taxChargedToCustomer ? appSettings.taxRate / 100 : 0

  // Detail pesanan yang sedang dibayar. Selalu diambil ulang tiap jendela dibuka supaya
  // angkanya tidak basi (ketinggalan dari perubahan terbaru).
  const {
    data: transaction,
    isLoading: isTransactionLoading,
    isFetching: isTransactionFetching,
  } = useQuery({
    queryKey: queryKeys.transactions.detail(transactionId),
    queryFn: () => transactionService.byId(transactionId),
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
  })

  // Semua pesanan yang masih terbuka — dipakai untuk tahu pesanan mana yang sudah
  // digabung ke pesanan ini. Juga diambil ulang tiap buka biar tidak basi.
  const { data: openTxs = [], isFetching: isOpenTransactionsFetching } = useQuery({
    queryKey: queryKeys.transactions.openMergeSourcesOf(transactionId),
    queryFn: () => transactionService.list({ status: 'open' }),
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
  })

  // Pesanan lain yang SUDAH digabung ke pesanan ini.
  const mergedFromOpen = useMemo(
    () => openTxs.filter((candidate) => candidate.mergedIntoId === transactionId),
    [openTxs, transactionId],
  )

  // Pesanan lain di meja yang BISA dipilih untuk ikut digabung (belum digabung ke mana pun).
  const candidateTxs = useMemo(
    () =>
      openTxs.filter(
        (candidate) => candidateSourceIds.includes(candidate.id) && candidate.mergedIntoId === null,
      ),
    [openTxs, candidateSourceIds],
  )

  // Apakah ada MEJA LAIN yang sudah digabung ke pembayaran ini? Kalau ya, tagihannya jadi
  // satu untuk seluruh meja -> kasir tidak boleh lagi memilih bayar sebagian pesanan saja
  // (gabung sifatnya meja-per-meja). Pemilih pesanan disembunyikan & SEMUA pesanan meja
  // ini ikut dibayar.
  const hasInterTableMerge = useMemo(
    () =>
      mergedFromOpen.some(
        (source) => tableNumber === null || source.tableNumber !== tableNumber,
      ),
    [mergedFromOpen, tableNumber],
  )

  // ============================================================
  // BAGIAN 2 — Ingatan form
  // ============================================================

  // Cara bayar: 'single' = Bayar Penuh, 'split' = Bayar Sebagian (dicicil).
  const [mode, setMode] = useState<Mode>('single')
  // Pesanan lain yang dicentang untuk ikut digabung. Default: semua tercentang
  // (kasus umum: bayar satu meja penuh sekaligus).
  const [selectedCandidates, setSelectedCandidates] = useState<Set<number>>(
    () => new Set(candidateSourceIds),
  )
  // Kalau daftar kandidat berubah, centang ulang semuanya.
  useEffect(() => {
    setSelectedCandidates(new Set(candidateSourceIds))
  }, [candidateSourceIds])

  // Pesanan kandidat yang benar-benar dibayar bersama. Normalnya = yang dicentang kasir.
  // Tapi kalau ada meja lain yang digabung, seluruh meja jadi satu tagihan -> SEMUA
  // pesanan meja ini ikut (centang diabaikan, pemilihnya juga disembunyikan).
  const selectedCandidateTxs = useMemo(
    () =>
      hasInterTableMerge
        ? candidateTxs
        : candidateTxs.filter((candidate) => selectedCandidates.has(candidate.id)),
    [candidateTxs, selectedCandidates, hasInterTableMerge],
  )

  const [methodCode, setMethodCode] = useState<PaymentMethod>('') // metode terpilih (kodenya)
  const [bank, setBank] = useState('') // nama bank (kalau metodenya butuh bank)
  const [discountAmount, setDiscountAmount] = useState(0) // diskon (rupiah)
  const [amount, setAmount] = useState(0) // nominal cicilan (hanya untuk Bayar Sebagian)
  const [combineOpen, setCombineOpen] = useState(false) // jendela Gabung Meja terbuka?
  // Langkah jendela: 'input' (isi dulu) lalu 'review' (periksa rincian sebelum benar-benar bayar).
  const [step, setStep] = useState<'input' | 'review'>('input')
  // Uang tunai yang diterima dari pelanggan (untuk hitung kembalian). Ikut disimpan ke
  // server supaya kembalian tiap pembayaran tercatat permanen di struk.
  const [cashReceived, setCashReceived] = useState(0)

  // Kalau sudah ada pembayaran masuk -> paksa mode Bayar Sebagian (tak bisa balik ke Penuh).
  useEffect(() => {
    if (transaction && transaction.payments.length > 0 && mode !== 'split') {
      setMode('split')
    }
  }, [transaction, mode])

  // Ganti cara bayar -> balik ke langkah isi (supaya tidak nyangkut di review).
  useEffect(() => {
    setStep('input')
  }, [mode])

  // ============================================================
  // BAGIAN 3 — Hitungan (total, sisa, kembalian)
  // ============================================================

  // Apakah ini pembayaran pertama (belum ada pembayaran sama sekali)?
  const isFirstSlice = !transaction || transaction.payments.length === 0
  // Subtotal yang ditagih:
  //  - Pembayaran pertama : subtotal pesanan ini + semua pesanan yang digabung.
  //  - Setelah itu        : server sudah menyimpan totalnya, jadi tinggal dihitung balik
  //                         dari angka tersimpan (biar tak terpengaruh perubahan tarif pajak).
  const aggregateSubtotal = useMemo(() => {
    if (!transaction) return 0
    if (isFirstSlice) {
      return (
        transaction.subtotal +
        mergedFromOpen.reduce((sum, source) => sum + source.subtotal, 0) +
        selectedCandidateTxs.reduce((sum, source) => sum + source.subtotal, 0)
      )
    }
    return transaction.total - transaction.taxAmount + transaction.discountAmount
  }, [transaction, mergedFromOpen, selectedCandidateTxs, isFirstSlice])

  // Diskon yang dipakai (nilainya terkunci setelah pembayaran pertama).
  const effectiveDiscount = isFirstSlice ? discountAmount : (transaction?.discountAmount ?? 0)

  // Hitung pajak + total akhir dari subtotal & diskon.
  const { tax, total, base } = useMemo(
    () => calculatePB1(aggregateSubtotal, effectiveDiscount, taxRate),
    [aggregateSubtotal, effectiveDiscount, taxRate],
  )

  // Total yang sudah dibayar sejauh ini.
  const sumPayments = useMemo(
    () => (transaction?.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0),
    [transaction],
  )
  const sisa = Math.max(0, total - sumPayments) // sisa yang belum dibayar
  const isPaid = transaction?.status === 'paid' // sudah lunas?

  // Di mode cicil, kolom nominal otomatis diisi sebesar sisa.
  useEffect(() => {
    if (mode === 'split' && !isPaid) {
      setAmount(sisa)
    }
  }, [mode, sisa, isPaid])

  // Kalau total jadi Rp 0 (mis. diskon penuh), tidak ada yang perlu dicicil -> kunci ke
  // Bayar Penuh. (Tanpa ini mode cicil mentok: nominal wajib > 0 tapi tak boleh > sisa
  // yang sudah 0, jadi tombol Lanjut mati permanen.)
  useEffect(() => {
    if (total <= 0 && mode === 'split') {
      setMode('single')
    }
  }, [total, mode])

  // Metode yang boleh tampil: aktif + sesuai jenis pesanan (makan di tempat / bungkus),
  // urut sesuai pengaturan owner.
  const allMethods = useMemo<PaymentMethodView[]>(() => methodsQuery.data ?? [], [methodsQuery.data])
  const filteredMethods = useMemo<PaymentMethodView[]>(() => {
    if (!transaction) return []
    return allMethods
      .filter((method) => method.isActive)
      .filter((method) => (transaction.orderType === 'dineIn' ? method.allowDineIn : method.allowTakeaway))
      .sort((methodA, methodB) => methodA.displayOrder - methodB.displayOrder)
  }, [allMethods, transaction])

  // Pilih otomatis metode pertama; kalau metode terpilih jadi tidak tersedia (mis. ganti
  // jenis pesanan), ganti ke yang pertama.
  useEffect(() => {
    if (!methodCode && filteredMethods.length > 0) {
      setMethodCode(filteredMethods[0].code)
    }
    if (methodCode && filteredMethods.length > 0 && !filteredMethods.some((method) => method.code === methodCode)) {
      setMethodCode(filteredMethods[0].code)
      setBank('')
    }
  }, [methodCode, filteredMethods])

  const selectedMethod = useMemo(
    () => filteredMethods.find((method) => method.code === methodCode) ?? null,
    [filteredMethods, methodCode],
  )
  const needsBank = selectedMethod?.requiresBank ?? false // metode ini butuh isi bank?
  // Hanya metode tunai yang ada kembalian. Penanda: kodenya 'cash'.
  const isCashMethod = selectedMethod?.code === 'cash'
  // Nominal yang ditagih di langkah ini (Penuh = total, Cicil = nominal cicilan).
  const amountToCharge = mode === 'single' ? total : amount
  const changeDue = isCashMethod ? Math.max(0, cashReceived - amountToCharge) : 0 // kembalian
  const cashShort = isCashMethod && cashReceived < amountToCharge // uang diterima kurang?
  // Batas wajar uang diterima: tagihan dibulatkan ke atas ke kelipatan Rp 100.000 (pecahan
  // terbesar). Lebih dari ini dianggap salah ketik. Tidak dipaksa, cuma diblokir saat submit.
  const cashMax = Math.ceil(amountToCharge / 100000) * 100000
  const cashOver = isCashMethod && cashReceived > cashMax

  // Reset uang diterima kalau ganti metode atau nominal tagihan berubah.
  useEffect(() => {
    setCashReceived(0)
  }, [methodCode, amountToCharge])

  // Daftar bank yang bisa dipilih untuk metode ini (yang aktif saja).
  const bankOptions = useMemo<ComboboxOption[]>(() => {
    if (!selectedMethod) return []
    return selectedMethod.banks
      .filter((bankEntry) => bankEntry.isActive)
      .map((bankEntry) => ({
        value: bankEntry.name,
        label: bankEntry.name,
      }))
  }, [selectedMethod])

  // ============================================================
  // BAGIAN 4 — Segarkan data setelah berubah
  // ============================================================

  // Setelah pembayaran berubah: segarkan detail pesanan + daftar pesanan + dashboard +
  // laporan + stok menu, supaya layar tidak menampilkan angka lama.
  function invalidateAfterPaymentChange() {
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.detail(transactionId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.openMergeSourcesOf(transactionId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.byTable(tableNumber) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.openToday })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.openTakeaway })
    queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
    queryClient.invalidateQueries({ queryKey: queryKeys.ownerReport })
    queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
  }

  // Setelah gabung / lepas meja: segarkan detail pesanan + sumber gabungan + status meja.
  function invalidateAfterMergeChange() {
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.detail(transactionId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.openMergeSourcesOf(transactionId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.openToday })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.byTable(tableNumber) })
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
  }

  // ============================================================
  // BAGIAN 5 — Aksi ke server
  // ============================================================

  // Kirim 1 pembayaran ke server (penuh atau cicilan).
  const addPayMutation = useMutation({
    mutationFn: (payload: AddPaymentPayload) =>
      transactionService.addPayment(transactionId, payload),
    onSuccess: (updatedTransaction) => {
      if (updatedTransaction.status === 'paid') {
        toast.success(`Pembayaran ${formatCurrency(updatedTransaction.total)} berhasil`)
      } else {
        toast.success('Slice pembayaran ditambahkan')
      }
      invalidateAfterPaymentChange()
      // Kalau belum lunas, siapkan kolom untuk cicilan berikutnya.
      if (updatedTransaction.status !== 'paid') {
        setBank('')
        // Kosongkan uang diterima supaya tender cicilan sebelumnya tidak terbawa ke
        // cicilan berikutnya (kasir wajib isi ulang untuk cicilan tunai baru).
        setCashReceived(0)
        // Balik ke langkah isi supaya kasir bisa pilih metode + nominal cicilan berikutnya
        // (kalau tidak, jendela nyangkut di langkah "Periksa rincian").
        setStep('input')
        // nominal akan terisi ulang sebesar sisa lewat efek di BAGIAN 3
      }
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal proses pembayaran'),
  })

  // Hapus 1 cicilan pembayaran (hanya selama belum lunas).
  const removePayMutation = useMutation({
    mutationFn: (paymentId: number) =>
      transactionService.removePayment(transactionId, paymentId),
    onSuccess: () => {
      toast.success('Slice pembayaran dihapus')
      // Sama seperti saat menambah pembayaran: segarkan SEMUA data terkait, bukan cuma
      // detail pesanan. Kalau hanya detail yang disegarkan, daftar pesanan per-meja
      // (byTable) dan penanda meja di picker (openToday) masih memegang data lama dengan
      // payments.length > 0 -> meja tetap terkunci "dibayar sebagian" padahal cicilannya
      // sudah dihapus.
      invalidateAfterPaymentChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal hapus slice'),
  })

  // Lepas SATU MEJA penuh dari gabungan: semua pesanan meja itu dilepas sekaligus
  // (gabung sifatnya per-meja, bukan per-pesanan). Hanya boleh kalau di pesanan tujuan
  // belum ada pembayaran.
  const unmergeMutation = useMutation({
    mutationFn: async (sourceIds: number[]) => {
      for (const sourceId of sourceIds) {
        await transactionService.unmerge(sourceId)
      }
    },
    onSuccess: () => {
      toast.success('Meja dilepas dari gabungan')
      invalidateAfterMergeChange()
    },
    onError: (error: Error) => toast.error(error.message || 'Gagal lepas merge'),
  })

  // ============================================================
  // BAGIAN 6 — Apa yang terjadi saat tombol diklik
  // ============================================================

  // Tombol "Lanjut" (Bayar Penuh): periksa dulu, lalu pindah ke langkah review. Belum mengirim apa pun.
  const handleSingleNext = (event: FormEvent) => {
    event.preventDefault()
    if (singleSubmitDisabled) return
    setStep('review')
  }

  // Benar-benar bayar penuh (dari langkah review).
  const doSubmitSingle = () => {
    if (!transaction || isPaid || !selectedMethod) return
    const finalBank = needsBank ? bank.trim() : undefined
    addPayMutation.mutate({
      method: selectedMethod.code,
      bank: finalBank,
      amount: total,
      cashReceived: isCashMethod ? cashReceived : undefined,
      discountAmount,
      mergeSourceIds: selectedCandidateTxs.map((source) => source.id),
    })
  }

  // Tombol "Lanjut" (cicilan): periksa, lalu ke langkah review.
  const handleSliceNext = (event: FormEvent) => {
    event.preventDefault()
    if (sliceSubmitDisabled) return
    setStep('review')
  }

  // Benar-benar kirim 1 cicilan (dari langkah review). Diskon & gabungan hanya dikirim
  // di cicilan pertama.
  const doSubmitSlice = () => {
    if (!transaction || isPaid || !selectedMethod) return
    const finalBank = needsBank ? bank.trim() : undefined
    addPayMutation.mutate({
      method: selectedMethod.code,
      bank: finalBank,
      amount,
      cashReceived: isCashMethod ? cashReceived : undefined,
      discountAmount: isFirstSlice ? discountAmount : undefined,
      mergeSourceIds: isFirstSlice ? selectedCandidateTxs.map((source) => source.id) : undefined,
    })
  }

  // Tagihan gratis (total Rp 0, mis. diskon penuh): tutup tanpa pembayaran. Server tetap
  // perlu sebuah metode, tapi tidak membuat baris pembayaran karena nominal & total = 0.
  const doSettleFree = () => {
    if (!transaction || isPaid) return
    const safeMethod = filteredMethods.find((method) => !method.requiresBank) ?? filteredMethods[0]
    if (!safeMethod) return
    addPayMutation.mutate({
      method: safeMethod.code,
      amount: 0,
      discountAmount,
      mergeSourceIds: selectedCandidateTxs.map((source) => source.id),
    })
  }

  // Hapus 1 cicilan.
  const handleRemoveSlice = (paymentId: number) => {
    removePayMutation.mutate(paymentId)
  }

  // Setelah berhasil gabung meja: tutup jendelanya + segarkan data.
  const handleCombineSuccess = () => {
    setCombineOpen(false)
    invalidateAfterMergeChange()
  }

  // Bahan untuk cetak struk PDF: identitas resto + tarif pajak + cara menampilkan nama metode.
  const receiptOptions = useMemo(
    () => ({
      identity: appSettings
        ? {
            restaurantName: appSettings.restaurantName,
            restaurantAddress: appSettings.restaurantAddress,
            openingHours: appSettings.openingHours,
            restaurantPhone: appSettings.restaurantPhone,
            restaurantLogoUrl: appSettings.restaurantLogoUrl,
          }
        : null,
      taxRate: appSettings?.taxRate ?? 10,
      paymentLabel: (code: string) => allMethods.find((method) => method.code === code)?.label ?? code,
    }),
    [appSettings, allMethods],
  )

  // Total kembalian = jumlah kembalian dari semua pembayaran tunai (uang diterima - nominal).
  // Dibaca dari pembayaran tersimpan, jadi tetap benar walau ada beberapa cicilan tunai.
  const totalChange = (transaction?.payments ?? []).reduce((sum, payment) => {
    if (payment.cashReceived == null) {
      return sum
    }
    return sum + Math.max(0, payment.cashReceived - payment.amount)
  }, 0)

  // Cetak / unduh struk PDF.
  const handlePrintReceipt = () => {
    if (!transaction) return
    generateReceiptPdf(transaction, receiptOptions)
  }

  // ============================================================
  // BAGIAN 7 — Kapan tombol dimatikan
  // ============================================================

  const submitting = addPayMutation.isPending // sedang mengirim ke server
  // Saat pembayaran pertama dan datanya masih disegarkan, angka bisa belum final -> blokir
  // submit dulu (supaya kasir tidak mengonfirmasi angka basi, mis. 47k padahal 77k).
  const firstSliceDataStale = isFirstSlice && (isTransactionFetching || isOpenTransactionsFetching)
  // Tombol Bayar Penuh dimatikan kalau ada masalah: sedang kirim / data belum final /
  // metode belum dipilih / bank belum diisi / diskon kebesaran / tagihan 0 / uang tunai
  // kurang atau kelebihan.
  const singleSubmitDisabled =
    submitting ||
    firstSliceDataStale ||
    !selectedMethod ||
    (needsBank && !bank.trim()) ||
    discountAmount > aggregateSubtotal ||
    aggregateSubtotal <= 0 ||
    cashShort ||
    cashOver

  // Tombol cicilan dimatikan kalau: sedang kirim / data belum final / metode belum dipilih /
  // nominal 0 atau melebihi sisa / bank belum diisi / diskon kebesaran / uang tunai bermasalah.
  const sliceSubmitDisabled =
    submitting ||
    firstSliceDataStale ||
    !selectedMethod ||
    amount <= 0 ||
    amount > sisa ||
    (needsBank && !bank.trim()) ||
    (isFirstSlice && discountAmount > aggregateSubtotal) ||
    cashShort ||
    cashOver

  // Sembunyikan pilihan Penuh/Sebagian kalau sudah ada pembayaran (terkunci ke sebagian),
  // atau tagihan gratis (total Rp 0 -> tidak ada yang perlu dicicil).
  const modeToggleHidden = (transaction?.payments.length ?? 0) > 0 || total <= 0
  // Tombol Gabung Meja muncul hanya saat bayar 1 meja PENUH (allowCombine), untuk
  // pesanan meja, belum lunas, DAN belum ada pembayaran (pesanan yang sudah dibayar
  // sebagian terkunci, tidak bisa ditambahi gabungan). Di "Bayar Pesanan ini saja"
  // allowCombine = false -> tombol tidak muncul (gabung itu antar-meja, bukan per-pesanan).
  const showCombineButton =
    allowCombine && tableNumber !== null && !isPaid && (transaction?.payments.length ?? 0) === 0

  // ============================================================
  // BAGIAN 8 — Kirim semua ke tampilan
  // ============================================================

  return {
    // data + status memuat
    transaction,
    isTransactionLoading,
    isMethodsLoading: methodsQuery.isLoading,
    isMethodsError: methodsQuery.isError,
    appSettings,
    allMethods,
    filteredMethods,
    // hasil hitungan untuk ditampilkan
    mergedFromOpen,
    candidateTxs,
    selectedCandidateTxs,
    hasInterTableMerge,
    isFirstSlice,
    aggregateSubtotal,
    effectiveDiscount,
    base,
    tax,
    total,
    sumPayments,
    sisa,
    isPaid,
    selectedMethod,
    needsBank,
    isCashMethod,
    changeDue,
    cashShort,
    bankOptions,
    modeToggleHidden,
    showCombineButton,
    receiptOptions,
    singleSubmitDisabled,
    sliceSubmitDisabled,
    submitting,
    isRemovingPayment: removePayMutation.isPending,
    isUnmerging: unmergeMutation.isPending,
    totalChange,
    // ingatan form (dibaca & diubah tampilan)
    mode,
    setMode,
    step,
    setStep,
    methodCode,
    setMethodCode,
    bank,
    setBank,
    discountAmount,
    setDiscountAmount,
    amount,
    setAmount,
    cashReceived,
    setCashReceived,
    combineOpen,
    setCombineOpen,
    selectedCandidates,
    setSelectedCandidates,
    // aksi tombol (tampilan tidak menyentuh server langsung)
    unmerge: unmergeMutation.mutate,
    handleSingleNext,
    handleSliceNext,
    doSubmitSingle,
    doSubmitSlice,
    doSettleFree,
    handleRemoveSlice,
    handleCombineSuccess,
    handlePrintReceipt,
  }
}
