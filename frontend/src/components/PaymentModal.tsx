// PaymentModal — TAMPILAN jendela Pembayaran.
//
// Semua "otak"-nya ada di hook usePaymentFlow; file ini hanya menggambar layarnya
// (pilih metode, isi nominal, periksa rincian, layar sukses). PaymentModal cukup
// diberi: id pesanan + nomor meja + onClose + onSuccess.
//
// Layar bisa berubah jadi beberapa keadaan:
//   - Memuat / gagal memuat metode.
//   - Form pembayaran (langkah "input" lalu "review").
//   - Layar sukses setelah lunas (tombol Simpan Struk / Selesai).
//
// Dua cara bayar: "Bayar Penuh" (sekali lunas) dan "Bayar Sebagian" (dicicil). Begitu
// ada cicilan masuk, otomatis terkunci ke mode sebagian. Diskon hanya bisa diisi di
// pembayaran pertama. Penjelasan alur: docs/penjelasan-kode/ALUR-CART-PEMBAYARAN.md.
//
// Komponen kecil pembantu ada di bagian bawah file (MethodGrid, PaymentReview, dst).

import {
  Receipt,
  CreditCard,
  Link2,
  Loader2,
  Trash2,
  Plus,
  Check,
  Unlink,
  Printer,
} from 'lucide-react'
import * as LucideIcons from 'lucide-react'
import {
  type PaymentMethodView,
  type Transaction,
  type TransactionPayment,
} from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import {
  Dialog,
  Button,
  Input,
  Combobox,
  Badge,
} from '@/design-system/primitives'
import CombineTableModal from './CombineTableModal'
import ReceiptPreview from './ReceiptPreview'
import ActiveOrdersView from './ActiveOrdersView'
import { usePaymentFlow, type Mode } from '@/hooks/usePaymentFlow'

/** Ubah nama ikon (teks dari pengaturan) jadi komponen ikon. Kalau namanya tidak
 * dikenal, pakai ikon kartu sebagai cadangan. */
function resolveIcon(iconName: string): React.ComponentType<{ className?: string; size?: number; style?: React.CSSProperties }> {
  const Icon = (LucideIcons as unknown as Record<string, React.ComponentType<{ className?: string; size?: number; style?: React.CSSProperties }>>)[iconName]
  return Icon ?? CreditCard
}

interface PaymentModalProps {
  transactionId: number
  /** Nomor meja (untuk tombol Gabung Meja). null = bungkus (tombol gabung disembunyikan). */
  tableNumber: number | null
  /** Pesanan lain di meja yang sama yang BISA ikut digabung & dibayar bersama.
   * Kosong = tidak ada pilihan (bayar satu pesanan saja). Default semua tercentang;
   * kasir boleh hapus centang untuk bayar sebagian saja. Penggabungan baru terjadi
   * saat tombol bayar ditekan (bukan di awal), supaya batal tidak meninggalkan
   * gabungan yang nyangkut. */
  candidateSourceIds?: number[]
  /** Boleh tampilkan tombol "Gabung Meja Lain"? Hanya saat bayar 1 meja penuh.
   * Saat "Bayar Pesanan ini saja" (per-pesanan) -> false, gabung disembunyikan. */
  allowCombine?: boolean
  onClose: () => void
  /** Dipanggil setelah pesanan lunas. */
  onSuccess: () => void
}

export default function PaymentModal({
  transactionId,
  tableNumber,
  candidateSourceIds = [],
  allowCombine = false,
  onClose,
  onSuccess,
}: PaymentModalProps) {
  // Semua data + hitungan + aksi diambil dari hook usePaymentFlow. File ini cuma menampilkan.
  const {
    // data + status memuat
    transaction,
    isTransactionLoading,
    isMethodsLoading,
    isMethodsError,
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
    isRemovingPayment,
    isUnmerging,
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
    // aksi
    unmerge,
    handleSingleNext,
    handleSliceNext,
    doSubmitSingle,
    doSubmitSlice,
    doSettleFree,
    handleRemoveSlice,
    handleCombineSuccess,
    handlePrintReceipt,
  } = usePaymentFlow({ transactionId, tableNumber, candidateSourceIds, allowCombine })

  // Render
  if (isTransactionLoading || !transaction || isMethodsLoading) {
    return (
      <Dialog
        open
        onOpenChange={(isOpen) => !isOpen && onClose()}
        title="Pembayaran"
        size="md"
      >
        <div className="text-center py-8 text-neutral-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto" />
        </div>
      </Dialog>
    )
  }

  if (isMethodsError) {
    return (
      <Dialog
        open
        onOpenChange={(isOpen) => !isOpen && onClose()}
        title="Pembayaran"
        size="md"
      >
        <div className="text-center py-8 text-danger-700 text-body-sm">
          Gagal memuat metode pembayaran. Coba refresh halaman.
        </div>
      </Dialog>
    )
  }

  // Layar sukses setelah lunas (tidak menutup sendiri). Tombol: Simpan Struk / Selesai.
  if (isPaid) {
    return (
      <Dialog
        open
        onOpenChange={(isOpen) => !isOpen && onSuccess()}
        title={
          <span className="inline-flex items-center gap-2">
            <Check className="w-5 h-5 text-success-600" />
            Pembayaran Berhasil
          </span>
        }
        description={
          <span className="tabular-nums">
            Tx #{transaction.id}
            {tableNumber !== null && ` · Meja ${tableNumber}`}
          </span>
        }
        size="md"
        footer={
          <div className="flex gap-2 w-full">
            <Button
              variant="secondary"
              size="lg"
              onClick={handlePrintReceipt}
              leftIcon={<Printer className="w-5 h-5" />}
            >
              Simpan Struk
            </Button>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={onSuccess}
              leftIcon={<Check className="w-5 h-5" />}
            >
              Selesai
            </Button>
          </div>
        }
      >
        <div className="py-2 space-y-3">
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-12 h-12 rounded-full bg-success-100 flex items-center justify-center">
              <Check className="w-7 h-7 text-success-600" />
            </div>
            <p className="text-body-sm text-neutral-600">
              Total dibayar{' '}
              <span className="font-bold text-neutral-900 tabular-nums">{formatCurrency(transaction.total)}</span>
              {totalChange > 0 && (
                <>
                  {' · '}Kembalian{' '}
                  <span className="font-bold text-success-700 tabular-nums">
                    {formatCurrency(totalChange)}
                  </span>
                </>
              )}
            </p>
          </div>
          <ReceiptPreview tx={transaction} options={receiptOptions} />
        </div>
      </Dialog>
    )
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(isOpen) => !isOpen && onClose()}
        title={
          <span className="inline-flex items-center gap-2">
            <Receipt className="w-5 h-5 text-primary-600" />
            Pembayaran
            {mode === 'split' && (
              <Badge tone="primary" size="sm">
                Bayar Sebagian
              </Badge>
            )}
          </span>
        }
        description={
          <span className="tabular-nums">
            Tx #{transaction.id}
            {tableNumber !== null && ` · Meja ${tableNumber}`}
            {(() => {
              // Teks tambahan tergantung asal gabungan:
              //   - semua dari meja ini  -> "+ N pesanan"
              //   - semua dari meja lain -> "+ N meja digabung" (hitung MEJA berbeda,
              //     bukan jumlah pesanan — gabung sifatnya per-meja)
              //   - campuran             -> "N tagihan digabung"
              if (mergedFromOpen.length === 0) {
                return null
              }
              const intraSources = mergedFromOpen.filter(
                (source) => tableNumber !== null && source.tableNumber === tableNumber,
              )
              const interSources = mergedFromOpen.filter(
                (source) => tableNumber === null || source.tableNumber !== tableNumber,
              )
              const intraCount = intraSources.length
              const interTableCount = new Set(
                interSources.map((source) => source.tableNumber),
              ).size
              if (interSources.length === 0) {
                return ` · + ${intraCount} pesanan`
              }
              if (intraCount === 0) {
                return ` · + ${interTableCount} meja digabung`
              }
              return ` · ${interTableCount} meja digabung`
            })()}
          </span>
        }
        size="md"
        preventOutsideClose={submitting || isRemovingPayment}
        footer={
          step === 'review' ? (
            <div className="flex gap-2 w-full">
              <Button variant="secondary" size="lg" onClick={() => setStep('input')} disabled={submitting}>
                ← Ubah
              </Button>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                disabled={submitting}
                onClick={() => (mode === 'single' ? doSubmitSingle() : doSubmitSlice())}
              >
                {submitting ? 'Memproses…' : `Konfirmasi & Bayar · ${formatCurrency(mode === 'single' ? total : amount)}`}
              </Button>
            </div>
          ) : mode === 'single' ? (
            total <= 0 ? (
              // Tagihan gratis (Total Rp 0): tutup tanpa pembayaran, langsung (tanpa review).
              <Button
                variant="primary" size="lg" fullWidth
                loading={submitting}
                disabled={submitting}
                onClick={doSettleFree}
              >
                Tandai Lunas — Gratis (Rp 0)
              </Button>
            ) : (
              <Button
                variant="primary" size="lg" fullWidth
                form="payment-single-form" type="submit"
                disabled={singleSubmitDisabled}
              >
                {`Lanjut · ${formatCurrency(total)}`}
              </Button>
            )
          ) : (
            <Button
              variant="primary" size="lg" fullWidth
              form="payment-slice-form" type="submit"
              disabled={sliceSubmitDisabled}
            >
              <Plus className="w-5 h-5" />
              Lanjut · {formatCurrency(amount)}
            </Button>
          )
        }
      >
        <div className="space-y-4">
          {/* Tombol Gabung Meja + pilihan Penuh/Sebagian - HANYA di langkah isi. Di langkah
              review, isi tagihan dikunci (tak boleh gabung/ganti mode), cuma boleh konfirmasi. */}
          {step === 'input' && (showCombineButton || !modeToggleHidden) && (
            <div className="flex flex-wrap gap-2">
              {showCombineButton && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCombineOpen(true)}
                >
                  <Link2 className="w-4 h-4" />
                  Gabung Meja Lain
                </Button>
              )}
              {!modeToggleHidden && (
                <ModeToggle mode={mode} onChange={setMode} />
              )}
            </div>
          )}

          {/* Pemilih pesanan satu meja: centang pesanan mana saja yang dibayar bersama.
              Default semua tercentang. Penggabungan terjadi saat bayar. Hanya muncul di
              pembayaran pertama + masih ada pesanan yang bisa digabung. Begitu meja lain
              digabung, seluruh meja jadi satu tagihan -> pemilih disembunyikan (tidak boleh
              lagi bayar sebagian pesanan saja). */}
          {step === 'input' && transaction && isFirstSlice && candidateTxs.length > 0 && !hasInterTableMerge && (
            <PesananPickerPanel
              targetTransaction={transaction}
              candidates={candidateTxs}
              selected={selectedCandidates}
              onToggle={(id) =>
                setSelectedCandidates((previousSelected) => {
                  const nextSelected = new Set(previousSelected)
                  if (nextSelected.has(id)) {
                    nextSelected.delete(id)
                  } else {
                    nextSelected.add(id)
                  }
                  return nextSelected
                })
              }
              onSelectAll={(all) => {
                if (all) {
                  setSelectedCandidates(new Set(candidateTxs.map((candidate) => candidate.id)))
                } else {
                  setSelectedCandidates(new Set())
                }
              }}
              locked={submitting}
            />
          )}

          {/* Daftar pesanan yang SUDAH digabung (mis. dari Gabung Meja). Beda dari pemilih
              di atas yang masih sekadar kandidat. Ada tombol lepas kalau salah gabung. */}
          {step === 'input' && mergedFromOpen.length > 0 && (
            <MergedSourcesPanel
              targetTransaction={transaction}
              sources={mergedFromOpen}
              targetTableNumber={tableNumber}
              onUnmerge={(sourceIds) => unmerge(sourceIds)}
              unmerging={isUnmerging}
              locked={transaction.payments.length > 0 || isPaid}
            />
          )}

          {/* Ringkasan Total / Sudah Bayar / Sisa - hanya mode cicil + langkah isi. */}
          {step === 'input' && mode === 'split' && (
            <div
              className={cn(
                'rounded-xl border p-3 tabular-nums',
                isPaid
                  ? 'bg-success-50 border-success-200'
                  : 'bg-primary-50/50 border-primary-100',
              )}
            >
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Total" value={formatCurrency(total)} tone="neutral" />
                <Stat
                  label="Sudah Bayar"
                  value={formatCurrency(sumPayments)}
                  tone="neutral"
                />
                <Stat
                  label={isPaid ? 'Lunas' : 'Sisa'}
                  value={formatCurrency(sisa)}
                  tone={isPaid ? 'success' : 'primary'}
                  emphasis
                />
              </div>
            </div>
          )}

          {/* Daftar cicilan yang sudah masuk - hanya mode cicil + langkah isi (tombol hapus
              cicilan tidak boleh muncul di langkah review). */}
          {step === 'input' && mode === 'split' && transaction.payments.length > 0 && (
            <PaymentSlicesList
              slices={transaction.payments}
              methods={allMethods}
              onRemove={handleRemoveSlice}
              removing={isRemovingPayment}
              locked={isPaid}
            />
          )}

          {/* Area form isian - disembunyikan kalau sudah lunas */}
          {!isPaid && step === 'input' && (
            <>
              {mode === 'single' ? (
                <form id="payment-single-form" onSubmit={handleSingleNext} className="space-y-4">
                  {/* Total > 0: pilih metode + bank + uang diterima. Total = 0 (gratis):
                      semua itu tak perlu -> tampilkan catatan; tutup lewat tombol di bawah. */}
                  {total > 0 ? (
                    <>
                      <MethodGrid
                        methods={filteredMethods}
                        selectedCode={methodCode}
                        onChange={(method) => {
                          setMethodCode(method.code)
                          if (!method.requiresBank) {
                            setBank('')
                          }
                        }}
                      />
                      {needsBank && (
                        <div>
                          <Combobox
                            label={`Bank (${selectedMethod?.label})`}
                            value={bank}
                            onValueChange={setBank}
                            options={bankOptions}
                            placeholder="Pilih bank..."
                            searchPlaceholder="Cari nama bank..."
                            emptyText="Tidak ada bank cocok"
                            error={
                              bankOptions.length === 0
                                ? 'Belum ada bank aktif untuk metode ini. Hubungi owner.'
                                : undefined
                            }
                          />
                        </div>
                      )}
                      {isCashMethod && (
                        <CashTenderInput
                          amountToCharge={total}
                          value={cashReceived}
                          onChange={setCashReceived}
                          shortError={cashShort}
                          changeDue={changeDue}
                        />
                      )}
                    </>
                  ) : (
                    <div className="rounded-xl border border-success-200 bg-success-50/60 p-3 text-body-sm text-success-800">
                      Tagihan ini <span className="font-semibold">gratis</span> (diskon penuh) —
                      tidak ada pembayaran. Tekan tombol di bawah untuk menandai lunas.
                    </div>
                  )}
                  <Input
                    label="Diskon (opsional)"
                    type="number"
                    inputMode="numeric"
                    value={discountAmount || ''}
                    onChange={(event) =>
                      setDiscountAmount(Math.max(0, Number(event.target.value) || 0))
                    }
                    min={0}
                    max={aggregateSubtotal}
                    // Naik/turun per Rp 100 (pecahan terkecil rupiah).
                    step={100}
                    placeholder="0"
                    error={
                      discountAmount > aggregateSubtotal
                        ? 'Diskon tidak boleh melebihi subtotal.'
                        : undefined
                    }
                    helper="Input diskon manual."
                  />
                  <PaymentBreakdown
                    subtotal={aggregateSubtotal}
                    discount={discountAmount}
                    base={base}
                    tax={tax}
                    total={total}
                    taxRatePercent={appSettings?.taxEnabled && appSettings.taxChargedToCustomer ? appSettings.taxRate : 0}
                    alreadyPaid={0}
                  />
                </form>
              ) : (
                <form id="payment-slice-form" onSubmit={handleSliceNext} className="space-y-4">
                  <MethodGrid
                    methods={filteredMethods}
                    selectedCode={methodCode}
                    onChange={(method) => {
                      setMethodCode(method.code)
                      if (!method.requiresBank) {
                        setBank('')
                      }
                    }}
                  />
                  {needsBank && (
                    <div>
                      <Combobox
                        label={`Bank (${selectedMethod?.label})`}
                        value={bank}
                        onValueChange={setBank}
                        options={bankOptions}
                        placeholder="Pilih bank..."
                        searchPlaceholder="Cari nama bank..."
                        emptyText="Tidak ada bank cocok"
                        error={
                          bankOptions.length === 0
                            ? 'Belum ada bank aktif untuk metode ini. Hubungi owner.'
                            : undefined
                        }
                      />
                    </div>
                  )}
                  <div>
                    <Input
                      label="Nominal Pembayaran"
                      type="number"
                      inputMode="numeric"
                      value={amount || ''}
                      onChange={(event) => setAmount(Math.max(0, Number(event.target.value) || 0))}
                      // Aturan kolom angka HTML: nilainya harus kelipatan dari step, dihitung
                      // mulai dari min. Pakai min=100 + step=100 supaya nominal genap ratusan
                      // (mis. 20.000) tetap diterima. min=100 = bayar minimal Rp 100.
                      min={100}
                      max={sisa}
                      // Naik/turun per Rp 100 (tidak ada pecahan di bawah itu).
                      step={100}
                      placeholder="0"
                      error={
                        amount > sisa
                          ? `Melebihi sisa Rp ${formatCurrency(sisa).replace('Rp', '').trim()}`
                          : undefined
                      }
                      autoFocus
                    />
                    {amount !== sisa && sisa > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmount(sisa)}
                        className="mt-1.5 text-caption text-primary-600 hover:text-primary-700 underline-offset-2 hover:underline"
                      >
                        Isi sisa ({formatCurrency(sisa)})
                      </button>
                    )}
                  </div>
                  {isCashMethod && (
                    <CashTenderInput
                      amountToCharge={amount}
                      value={cashReceived}
                      onChange={setCashReceived}
                      shortError={cashShort}
                      changeDue={changeDue}
                    />
                  )}
                  <Input
                    label="Diskon (opsional)"
                    type="number"
                    inputMode="numeric"
                    value={isFirstSlice ? (discountAmount || '') : (effectiveDiscount || '')}
                    onChange={(event) =>
                      setDiscountAmount(Math.max(0, Number(event.target.value) || 0))
                    }
                    min={0}
                    max={aggregateSubtotal}
                    // Naik/turun per Rp 100 (pecahan terkecil rupiah).
                    step={100}
                    placeholder="0"
                    disabled={!isFirstSlice}
                    error={
                      isFirstSlice && discountAmount > aggregateSubtotal
                        ? 'Diskon tidak boleh melebihi subtotal.'
                        : undefined
                    }
                    helper={
                      isFirstSlice
                        ? 'Hanya bisa di-set saat pembayaran pertama.'
                        : 'Terkunci setelah pembayaran pertama.'
                    }
                  />
                  <PaymentBreakdown
                    subtotal={aggregateSubtotal}
                    discount={effectiveDiscount}
                    base={base}
                    tax={tax}
                    total={total}
                    taxRatePercent={appSettings?.taxEnabled && appSettings.taxChargedToCustomer ? appSettings.taxRate : 0}
                    alreadyPaid={sumPayments}
                  />
                </form>
              )}
            </>
          )}

          {!isPaid && step === 'review' && (
            <PaymentReview
              mode={mode}
              items={[...transaction.items, ...mergedFromOpen.flatMap((source) => source.items), ...selectedCandidateTxs.flatMap((source) => source.items)]}
              subtotal={aggregateSubtotal}
              discount={effectiveDiscount}
              base={base}
              tax={tax}
              total={total}
              taxRatePercent={appSettings?.taxEnabled && appSettings.taxChargedToCustomer ? appSettings.taxRate : 0}
              methodLabel={`${selectedMethod?.label ?? ''}${needsBank && bank ? ` · ${bank}` : ''}`}
              sliceAmount={mode === 'split' ? amount : total}
              sisaAfter={mode === 'split' ? Math.max(0, sisa - amount) : 0}
              alreadyPaid={mode === 'split' ? sumPayments : 0}
              cashReceived={isCashMethod ? cashReceived : null}
              changeDue={changeDue}
            />
          )}
        </div>
      </Dialog>

      {/* Combine Tables overlay - PaymentModal sebagai target meja */}
      {combineOpen && tableNumber !== null && (
        <CombineTableModal
          targetTableId={tableNumber}
          onClose={() => setCombineOpen(false)}
          onSuccess={handleCombineSuccess}
        />
      )}
    </>
  )
}

// ============================================================
// Sub-components
// ============================================================

function MergedSourcesPanel({
  targetTransaction,
  sources,
  targetTableNumber,
  onUnmerge,
  unmerging,
  locked,
}: {
  targetTransaction: Transaction
  sources: Transaction[]
  targetTableNumber: number | null
  /** Lepas SATU MEJA: daftar id semua pesanan meja itu (gabung sifatnya per-meja). */
  onUnmerge: (sourceIds: number[]) => void
  unmerging: boolean
  locked: boolean
}) {
  // Pisahkan gabungan dari meja yang SAMA (pesanan satu meja yang dibayar bersama) vs dari
  // meja LAIN (Gabung Meja). Ditampilkan beda: yang se-meja tampil sebagai daftar pesanan
  // biasa (Pesanan #1, #2) seperti di keranjang — bukan "pesanan tambahan" — supaya tidak
  // membingungkan ("gabungan dari Meja 1 ke Meja 1" terdengar aneh).
  const intraSources = sources.filter(
    (source) => targetTableNumber !== null && source.tableNumber === targetTableNumber,
  )
  const interSources = sources.filter(
    (source) => targetTableNumber === null || source.tableNumber !== targetTableNumber,
  )

  // Pesanan satu meja yang dibayar bersama: induk + pesanan se-meja yang digabung, diurut
  // by waktu buat -> tampil Pesanan #1, #2 (read-only, sama persis dengan tampilan keranjang).
  const sameTableOrders = [targetTransaction, ...intraSources].sort((orderA, orderB) =>
    orderA.createdAt.localeCompare(orderB.createdAt),
  )

  return (
    <div className="space-y-2">
      {intraSources.length > 0 && (
        <div className="space-y-2">
          <p className="text-label text-neutral-600">
            {targetTableNumber !== null ? `Pesanan Meja ${targetTableNumber}` : 'Pesanan'}
          </p>
          <ActiveOrdersView orders={sameTableOrders} />
        </div>
      )}
      {interSources.length > 0 && (
        <MergedTablesSection
          sources={interSources}
          targetTableNumber={targetTableNumber}
          onUnmerge={onUnmerge}
          unmerging={unmerging}
          locked={locked}
        />
      )}
    </div>
  )
}

/** Satu baris per MEJA sumber (bukan per pesanan). Gabung sifatnya meja-per-meja: kalau
 * Meja 8 punya 2 pesanan, tetap tampil satu baris "Meja 8" dengan total tagihannya, dan
 * tombol lepas melepas SEMUA pesanan Meja 8 sekaligus. */
function MergedTablesSection({
  sources,
  targetTableNumber,
  onUnmerge,
  unmerging,
  locked,
}: {
  sources: Transaction[]
  targetTableNumber: number | null
  onUnmerge: (sourceIds: number[]) => void
  unmerging: boolean
  locked: boolean
}) {
  // Kelompokkan pesanan sumber per nomor meja -> satu kartu = satu meja.
  const groups: {
    tableNumber: number | null
    label: string
    orderIds: number[]
    itemCount: number
    subtotal: number
  }[] = []
  for (const source of sources) {
    const existingGroup = groups.find((group) => group.tableNumber === source.tableNumber)
    if (existingGroup) {
      existingGroup.orderIds.push(source.id)
      existingGroup.itemCount += source.items.length
      existingGroup.subtotal += source.subtotal
    } else {
      groups.push({
        tableNumber: source.tableNumber,
        label: source.tableNumber !== null ? `Meja ${source.tableNumber}` : 'Takeaway',
        orderIds: [source.id],
        itemCount: source.items.length,
        subtotal: source.subtotal,
      })
    }
  }

  const unlinkHint =
    targetTableNumber !== null
      ? `lepas dari gabungan Meja ${targetTableNumber}`
      : 'lepas dari gabungan'

  return (
    <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-label text-primary-800">
          Meja digabung ({groups.length})
        </p>
        {locked && (
          <span className="text-caption text-neutral-500 italic">
            Terkunci (sudah ada pembayaran)
          </span>
        )}
      </div>
      <ul className="space-y-1.5">
        {groups.map((group) => (
          <li
            key={group.label}
            className="flex items-center gap-2 p-2.5 rounded-lg bg-white border border-primary-100"
          >
            <div className="flex-1 min-w-0">
              <p className="text-body-sm font-medium text-neutral-900 inline-flex items-center gap-2">
                {group.label}
                <span className="text-caption text-neutral-500">
                  {group.itemCount} item
                </span>
              </p>
            </div>
            <span className="text-body-sm font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
              {formatCurrency(group.subtotal)}
            </span>
            {!locked && (
              <button
                type="button"
                onClick={() => onUnmerge(group.orderIds)}
                disabled={unmerging}
                aria-label={`Lepas ${group.label} - ${unlinkHint}`}
                title={`Lepas ${group.label} - ${unlinkHint}`}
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
          </li>
        ))}
      </ul>
    </div>
  )
}

function PesananPickerPanel({
  targetTransaction,
  candidates,
  selected,
  onToggle,
  onSelectAll,
  locked,
}: {
  targetTransaction: Transaction
  candidates: Transaction[]
  selected: Set<number>
  onToggle: (id: number) => void
  onSelectAll: (all: boolean) => void
  locked: boolean
}) {
  // Nomor urut pesanan per meja: urutkan dari yang paling lama, lalu beri nomor 1, 2, ...
  const allByTime = [targetTransaction, ...candidates].sort((transactionA, transactionB) =>
    transactionA.createdAt.localeCompare(transactionB.createdAt),
  )
  const seqOf = (transactionId: number) =>
    allByTime.findIndex((transaction) => transaction.id === transactionId) + 1

  const allSelected =
    candidates.length > 0 && candidates.every((candidate) => selected.has(candidate.id))
  const noneSelected = candidates.every((candidate) => !selected.has(candidate.id))
  const selectedCount = 1 + selected.size // target always counts
  const totalCount = 1 + candidates.length

  return (
    <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <p className="text-label text-primary-800">
          Pilih pesanan untuk dibayar ({selectedCount}/{totalCount})
        </p>
        {!locked && candidates.length > 0 && (
          <button
            type="button"
            onClick={() => onSelectAll(!allSelected)}
            className="text-caption font-medium text-primary-700 hover:text-primary-800 hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 rounded px-0.5"
          >
            {allSelected ? 'Hapus semua centang' : noneSelected ? 'Pilih semua' : 'Pilih semua'}
          </button>
        )}
      </div>
      <ul className="space-y-1.5">

        {/* Baris target - selalu tercentang & terkunci. Selalu jadi penerima pembayaran. */}
        <PesananPickerRow
          transaction={targetTransaction}
          sequence={seqOf(targetTransaction.id)}
          checked
          locked={true}
          lockReason="target pembayaran"
          onToggle={() => {}}
        />
        {/* Baris kandidat - bisa dicentang/tidak */}
        {candidates.map((candidate) => (
          <PesananPickerRow
            key={candidate.id}
            transaction={candidate}
            sequence={seqOf(candidate.id)}
            checked={selected.has(candidate.id)}
            locked={locked}
            onToggle={() => onToggle(candidate.id)}
          />
        ))}
      </ul>
      {!locked && (
        <p className="text-caption text-neutral-500">
          Pesanan yang tidak dicentang tetap terbuka di meja ini & bisa dibayar terpisah.
        </p>
      )}
    </div>
  )
}

function PesananPickerRow({
  transaction,
  sequence,
  checked,
  locked,
  lockReason,
  onToggle,
}: {
  transaction: Transaction
  sequence: number
  checked: boolean
  locked: boolean
  lockReason?: string
  onToggle: () => void
}) {
  const disabled = locked
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onToggle()}
        className={cn(
          'w-full flex items-center gap-2 p-2.5 rounded-lg border transition-colors text-left',
          checked
            ? 'bg-white border-primary-300'
            : 'bg-neutral-50/60 border-neutral-200/60 hover:bg-neutral-50',
          disabled && 'cursor-not-allowed opacity-90',
          !disabled && 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'h-[18px] w-[18px] shrink-0 rounded-[4px] border flex items-center justify-center transition-colors',
            checked
              ? 'bg-primary-600 border-primary-600 text-white'
              : 'bg-white border-neutral-300',
            disabled && checked && 'bg-primary-500 border-primary-500',
          )}
        >
          {checked && <Check className="h-3 w-3" strokeWidth={3.5} />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-medium text-neutral-900 inline-flex items-center gap-2 flex-wrap">
            Pesanan #{sequence}
            <Badge tone="neutral" size="sm">
              Tx #{transaction.id}
            </Badge>
            <span className="text-caption text-neutral-500">
              {transaction.items.length} item
            </span>
          </p>
          {lockReason && (
            <p className="text-caption text-neutral-500 italic mt-0.5">{lockReason}</p>
          )}
        </div>
        <span className="text-body-sm font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
          {formatCurrency(transaction.subtotal)}
        </span>
      </button>
    </li>
  )
}

function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (nextMode: Mode) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Mode pembayaran"
      className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5"
    >
      {(['single', 'split'] as const).map((modeOption) => {
        const active = mode === modeOption
        return (
          <button
            key={modeOption}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(modeOption)}
            className={cn(
              'min-h-[36px] px-3 rounded-md text-body-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
              active
                ? 'bg-primary-50 text-primary-800 ring-1 ring-primary-500/40'
                : 'text-neutral-600 hover:bg-neutral-50',
            )}
          >
            {modeOption === 'single' ? 'Bayar Penuh' : 'Bayar Sebagian'}
          </button>
        )
      })}
    </div>
  )
}

function MethodGrid({
  methods,
  selectedCode,
  onChange,
}: {
  /** Daftar metode yang sudah disaring (aktif + sesuai jenis pesanan). */
  methods: PaymentMethodView[]
  selectedCode: string
  onChange: (method: PaymentMethodView) => void
}) {
  if (methods.length === 0) {
    return (
      <div className="rounded-xl border border-warning-200 bg-warning-50/60 p-3 text-body-sm text-warning-800">
        Belum ada metode pembayaran aktif untuk tipe pesanan ini. Hubungi owner.
      </div>
    )
  }
  return (
    <div>
      <p className="text-label text-neutral-700 mb-2">Metode Pembayaran</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {methods.map((method) => {
          const Icon = resolveIcon(method.iconName)
          const active = selectedCode === method.code
          // Pakai warna metode (dari pengaturan) untuk garis + ikon saat dipilih.
          return (
            <button
              key={method.code}
              type="button"
              onClick={() => onChange(method)}
              aria-pressed={active}
              className={cn(
                'min-h-[72px] py-3 px-2 rounded-lg border text-body-sm font-medium transition-colors',
                'flex flex-col items-center justify-center gap-1.5',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                active
                  ? 'border-primary-500 text-primary-800 ring-1 ring-primary-500/40'
                  : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100',
              )}
              style={
                active
                  ? { backgroundColor: `${method.colorHex}15`, borderColor: method.colorHex }
                  : undefined
              }
            >
              <Icon
                className={cn('w-5 h-5', !active && 'text-neutral-500')}
                style={active ? { color: method.colorHex } : undefined}
              />
              <span className="leading-tight text-center">{method.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function PaymentSlicesList({
  slices,
  methods,
  onRemove,
  removing,
  locked,
}: {
  slices: TransactionPayment[]
  /** Daftar metode pembayaran, untuk mencari label + ikon tiap cicilan. */
  methods: PaymentMethodView[]
  onRemove: (paymentId: number) => void
  removing: boolean
  locked: boolean
}) {
  return (
    <div>
      <p className="text-label text-neutral-700 mb-2">
        Riwayat pembayaran ({slices.length})
      </p>
      <div className="space-y-2">
        {slices.map((slice, index) => {
          const meta = methods.find((method) => method.code === slice.method)
          const Icon = resolveIcon(meta?.iconName ?? 'CreditCard')
          const label = meta?.label ?? slice.method
          return (
            <div
              key={slice.id}
              className="flex items-center gap-3 p-2.5 rounded-lg bg-neutral-50/80 border border-neutral-200/60"
            >
              <span className="h-7 w-7 shrink-0 rounded-md bg-white border border-neutral-200 inline-flex items-center justify-center text-primary-600">
                <Icon className="w-3.5 h-3.5" style={meta ? { color: meta.colorHex } : undefined} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-body-sm font-medium text-neutral-900 inline-flex items-center gap-2">
                  #{index + 1} · {label}
                  {slice.bank && (
                    <Badge tone="neutral" size="sm">
                      {slice.bank}
                    </Badge>
                  )}
                </p>
                <p className="text-caption text-neutral-500">
                  Oleh {slice.recordedByName}
                </p>
              </div>
              <span className="text-body-sm font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
                {formatCurrency(slice.amount)}
              </span>
              {!locked && (
                <button
                  type="button"
                  onClick={() => onRemove(slice.id)}
                  disabled={removing}
                  aria-label={`Hapus pembayaran #${index + 1}`}
                  className={cn(
                    'h-8 w-8 inline-flex items-center justify-center rounded-md text-danger-600 transition-colors',
                    'hover:bg-danger-50 active:bg-danger-100',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger-500/40',
                    'disabled:opacity-40 disabled:cursor-not-allowed',
                  )}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CashTenderInput({
  amountToCharge,
  value,
  onChange,
  shortError,
  changeDue,
}: {
  amountToCharge: number
  value: number
  onChange: (value: number) => void
  shortError: boolean
  changeDue: number
}) {
  // Tombol saran cepat: uang pas + pembulatan ke atas (5rb/10rb/20rb/50rb/100rb) di atas tagihan.
  const presets = Array.from(
    new Set(
      [amountToCharge, ...[5000, 10000, 20000, 50000, 100000].map((denomination) => Math.ceil(amountToCharge / denomination) * denomination)]
        .filter((value) => value >= amountToCharge),
    ),
  )
    .sort((amountA, amountB) => amountA - amountB)
    .slice(0, 4)
  // Batas wajar uang diterima: tagihan dibulatkan ke ATAS ke kelipatan Rp 100.000
  // (lembar terbesar). Mis. tagihan 145.000 -> maks 200.000. Lebih dari itu berarti
  // memberi lembar 100rb ekstra yang pasti balik. Nilai tetap bebas diketik; kalau
  // kelewatan ditandai error + tombol Lanjut dimatikan.
  const cashMax = Math.ceil(amountToCharge / 100000) * 100000
  const isOverMax = value > cashMax
  return (
    <div className="space-y-2">
      <Input
        label="Uang Diterima"
        type="number"
        inputMode="numeric"
        value={value || ''}
        onChange={(event) => onChange(Math.max(0, Number(event.target.value) || 0))}
        min={0}
        max={cashMax}
        step={100}
        placeholder="0"
        error={
          shortError
            ? `Kurang dari tagihan (${formatCurrency(amountToCharge)})`
            : isOverMax
              ? `Maksimal ${formatCurrency(cashMax)}`
              : undefined
        }
        helper={!shortError && !isOverMax ? `Maks ${formatCurrency(cashMax)}` : undefined}
      />
      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            className={cn(
              'min-h-[36px] px-3 rounded-lg border text-body-sm font-medium tabular-nums transition-colors',
              value === preset
                ? 'border-primary-500 bg-primary-50 text-primary-800'
                : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50',
            )}
          >
            {preset === amountToCharge ? 'Uang pas' : formatCurrency(preset)}
          </button>
        ))}
      </div>
      {changeDue > 0 && !isOverMax && (
        <div className="flex items-baseline justify-between rounded-lg bg-success-50 border border-success-200 px-3 py-2">
          <span className="text-body-sm text-success-800">Kembalian</span>
          <span className="text-title font-bold text-success-700 tabular-nums">{formatCurrency(changeDue)}</span>
        </div>
      )}
    </div>
  )
}

function PaymentReview({
  mode,
  items,
  subtotal,
  discount,
  base,
  tax,
  total,
  taxRatePercent,
  methodLabel,
  sliceAmount,
  sisaAfter,
  alreadyPaid,
  cashReceived,
  changeDue,
}: {
  mode: Mode
  items: { menuName: string; qty: number; subtotal: number; variantLabel?: string | null }[]
  subtotal: number
  discount: number
  base: number
  tax: number
  total: number
  taxRatePercent: number
  methodLabel: string
  sliceAmount: number
  sisaAfter: number
  /// Total yang SUDAH dibayar dari cicilan sebelumnya. 0 = belum ada.
  alreadyPaid: number
  cashReceived: number | null
  changeDue: number
}) {
  const taxActive = taxRatePercent > 0
  return (
    <div className="space-y-3">
      <p className="text-label text-neutral-700">Periksa rincian sebelum konfirmasi</p>
      <div className="rounded-xl border border-neutral-200 divide-y divide-neutral-100">
        <ul className="p-3 space-y-1.5 max-h-44 overflow-y-auto">
          {items.map((item, index) => (
            <li key={index} className="flex items-baseline justify-between gap-2 text-body-sm tabular-nums">
              <span className="min-w-0 truncate">
                {item.qty}× {item.menuName}
                {item.variantLabel ? <span className="text-neutral-500"> · {item.variantLabel}</span> : null}
              </span>
              <span className="whitespace-nowrap text-neutral-700">{formatCurrency(item.subtotal)}</span>
            </li>
          ))}
        </ul>
        <div className="p-3 space-y-1.5 tabular-nums">
          <Row label="Subtotal" value={formatCurrency(subtotal)} muted />
          {discount > 0 && <Row label="Diskon" value={`− ${formatCurrency(discount)}`} muted />}
          {taxActive && (
            <>
              <Row label="Setelah diskon" value={formatCurrency(base)} muted />
              <Row label={`PB1 ${taxRatePercent}%`} value={formatCurrency(tax)} muted />
            </>
          )}
          <div className="pt-2 mt-1 border-t border-neutral-200">
            <Row label="Total Tagihan" value={formatCurrency(total)} bold />
          </div>
        </div>
        <div className="p-3 space-y-1.5 tabular-nums">
          <Row label="Metode" value={methodLabel} muted />
          {cashReceived != null && (
            <>
              <Row label="Uang Diterima" value={formatCurrency(cashReceived)} muted />
              <Row label="Kembalian" value={formatCurrency(changeDue)} bold />
            </>
          )}
          {mode === 'split' && (
            <>
              {alreadyPaid > 0 && (
                <Row label="Sudah dibayar sebelumnya" value={formatCurrency(alreadyPaid)} muted />
              )}
              <Row label="Dibayar sekarang" value={formatCurrency(sliceAmount)} bold />
              <Row label={sisaAfter > 0 ? 'Sisa setelah ini' : 'Status'} value={sisaAfter > 0 ? formatCurrency(sisaAfter) : 'Lunas'} muted />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function PaymentBreakdown({
  subtotal,
  discount,
  base,
  tax,
  total,
  taxRatePercent,
  alreadyPaid,
}: {
  subtotal: number
  discount: number
  base: number
  tax: number
  total: number
  /** 0 = pajak PB1 nonaktif (baris pajak + "setelah diskon" disembunyikan). */
  taxRatePercent: number
  /** Total yang SUDAH dibayar dari cicilan sebelumnya. Kalau > 0, tampilkan baris
   *  "Sudah dibayar" + "Sisa Bayar" supaya angka akhir = yang benar-benar masih ditagih. */
  alreadyPaid: number
}) {
  const taxActive = taxRatePercent > 0
  const hasPaid = alreadyPaid > 0
  const remaining = Math.max(0, total - alreadyPaid)
  return (
    <div className="bg-primary-50/50 border border-primary-100 rounded-xl p-3.5 space-y-1.5 tabular-nums">
      <Row label="Subtotal" value={formatCurrency(subtotal)} muted />
      {discount > 0 && (
        <Row label="Diskon" value={`− ${formatCurrency(discount)}`} muted />
      )}
      {taxActive && (
        <>
          <Row label="Setelah diskon" value={formatCurrency(base)} muted />
          <Row label={`PB1 ${taxRatePercent}%`} value={formatCurrency(tax)} muted />
        </>
      )}
      {hasPaid ? (
        <>
          <div className="pt-2 mt-1 border-t border-primary-200">
            <Row label="Total Tagihan" value={formatCurrency(total)} muted />
          </div>
          <Row label="Sudah dibayar" value={`− ${formatCurrency(alreadyPaid)}`} muted />
          <div className="pt-2 mt-1 border-t border-primary-200">
            <Row label="Sisa Bayar" value={formatCurrency(remaining)} bold />
          </div>
        </>
      ) : (
        <div className="pt-2 mt-1 border-t border-primary-200">
          <Row label="Total Bayar" value={formatCurrency(total)} bold />
        </div>
      )}
    </div>
  )
}

function Row({
  label,
  value,
  muted,
  bold,
}: {
  label: string
  value: string
  muted?: boolean
  bold?: boolean
}) {
  return (
    <div className="flex justify-between items-baseline">
      <span
        className={cn(
          'text-body-sm',
          muted ? 'text-neutral-600' : 'text-neutral-900',
          bold && 'font-semibold',
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          'text-body',
          bold ? 'font-bold text-primary-700 text-title' : 'font-medium text-neutral-900',
        )}
      >
        {value}
      </span>
    </div>
  )
}

function Stat({
  label,
  value,
  tone,
  emphasis,
}: {
  label: string
  value: string
  tone: 'neutral' | 'primary' | 'success'
  emphasis?: boolean
}) {
  const toneClass =
    tone === 'success'
      ? 'text-success-700'
      : tone === 'primary'
        ? 'text-primary-700'
        : 'text-neutral-800'
  return (
    <div>
      <p className="text-caption text-neutral-500">{label}</p>
      <p
        className={cn(
          'tabular-nums',
          emphasis ? 'text-title font-bold' : 'text-body font-semibold',
          toneClass,
        )}
      >
        {value}
      </p>
    </div>
  )
}
