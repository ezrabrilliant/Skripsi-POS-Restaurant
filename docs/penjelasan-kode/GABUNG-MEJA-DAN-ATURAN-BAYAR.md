# 🔗 Gabung Meja, Cart Pembayaran & Aturan Bayar (teknis)

> Jejak data fitur **Gabung Meja** + **pembayaran** di halaman Kasir (`/pos`), tiap hop
> disertai cuplikan kode **persis dari file** + nomor baris — gaya sama dengan
> [ALUR-DATA-POS.md](ALUR-DATA-POS.md).
>
> **Lingkup:** model `mergedIntoId` → tampilan keranjang (gabungan) → hitungan tagihan di
> `usePaymentFlow` → finalize (merge + bayar atomik) → semua penjaga aturan (frontend &
> backend). Lanjutan dari [ALUR-DATA-POS.md](ALUR-DATA-POS.md) (Menu→Stok→Cart) dan
> [ALUR-CART-PEMBAYARAN.md](ALUR-CART-PEMBAYARAN.md) (konsep status meja).
>
> Dibuat 2026-06-10 · Ditulis ulang teknis 2026-06-18 (setelah fix `allowCombine` +
> gabung dihapus dari Status Meja).

***

## Daftar isi

1. [Model: status meja dihitung dari](#1-model-status-meja-dihitung-dari-mergedintoid) [`mergedIntoId`](#1-model-status-meja-dihitung-dari-mergedintoid)
2. [Keranjang menampilkan pesanan gabungan](#2-keranjang-menampilkan-pesanan-gabungan)
3. [`usePaymentFlow`](#3-usepaymentflow-menghitung-tagihan-gabungan) [menghitung tagihan gabungan](#3-usepaymentflow-menghitung-tagihan-gabungan)
4. [Finalize: merge + bayar dalam satu transaksi atomik](#4-finalize-merge--bayar-dalam-satu-transaksi-atomik)
5. [Aturan A — tombol Gabung hanya saat bayar 1 meja penuh (`allowCombine`)](#5-aturan-a--tombol-gabung-hanya-saat-bayar-1-meja-penuh-allowcombine)
6. [Aturan B — cicilan mengunci gabung & bayar-per-pesanan](#6-aturan-b--cicilan-mengunci-gabung--bayar-per-pesanan)
7. [Aturan C — pesanan yang sudah di-merge dibayar via induk](#7-aturan-c--pesanan-yang-sudah-di-merge-dibayar-via-induk)
8. [Aturan D — gabung hanya dari jendela Pembayaran POS](#8-aturan-d--gabung-hanya-dari-jendela-pembayaran-pos)
9. [Lepas gabungan (unmerge)](#9-lepas-gabungan-unmerge)
10. [Ringkasan aturan + file terlibat](#10-ringkasan-aturan--file-terlibat)

***

## 1. Model: status meja dihitung dari `mergedIntoId`

**Tidak ada tabel "meja".** Tiap pesanan = 1 baris `Transaction`. Status meja
**disimpulkan** dari daftar transaksi oleh fungsi murni di
[lib/tableStatus.ts](../../frontend/src/lib/tableStatus.ts). Penyambung gabungan hanya
**satu kolom pointer**: `mergedIntoId`.

| Kolom          | Arti                                                                         |
| -------------- | ---------------------------------------------------------------------------- |
| `tableNumber`  | Meja berapa (`null` = takeaway)                                              |
| `status`       | `open` / `paid` / `void`                                                     |
| `payments[]`   | Daftar pembayaran. Kosong = belum dibayar                                    |
| `mergedIntoId` | `null` = berdiri sendiri. Berisi angka = "tagihanku menempel ke pesanan itu" |

### 1.1 "Dibayar sebagian" = satu sumber kebenaran

[tableStatus.ts:13-15](../../frontend/src/lib/tableStatus.ts#L13):

```TypeScript
export function isPartiallyPaid(transaction: Transaction): boolean {
  return transaction.status === 'open' && transaction.payments.length > 0
}
```

### 1.2 Saat Meja 3 digabung ke Meja 5

Sistem **tidak** memindahkan item. Ia hanya menulis di pesanan Meja 3:
`mergedIntoId = id-pesanan-Meja-5`. Inilah inti **"di backend terpisah, di frontend
nyambung"** — frontend yang merangkai ulang dari pointer ini.

### 1.3 `deriveTableStatus` menghitung penanda picker meja

Tiga loop ringkas (skala ≤9 meja) menghasilkan `Set` penanda. Loop "tujuan gabungan
antar-meja" — [tableStatus.ts:110-122](../../frontend/src/lib/tableStatus.ts#L110):

```TypeScript
const mergedTargetTableNumbers = new Set<number>()
for (const source of openDineInToday) {
  if (source.mergedIntoId === null) {
    continue
  }
  const target = openDineInToday.find((candidate) => candidate.id === source.mergedIntoId)
  if (target == null || target.tableNumber === null) {
    continue
  }
  if (source.tableNumber !== target.tableNumber) {
    mergedTargetTableNumbers.add(target.tableNumber)
  }
}
```

Penanda `source.tableNumber !== target.tableNumber` itu yang membedakan **gabungan
ANTAR-meja** (ikon rantai oranye di picker) dari **gabungan SE-meja** (cuma "dibayar
sebagian"). Pesanan yang sudah menempel disembunyikan dari picker lewat
`mergedAwayTableNumbers` ([tableStatus.ts:92-103](../../frontend/src/lib/tableStatus.ts#L92))
supaya tidak dihitung dua kali.

***

## 2. Keranjang menampilkan pesanan gabungan

### 2.1 Kelompokkan pesanan yang menempel, per meja sumber

[tableStatus.ts:190-221](../../frontend/src/lib/tableStatus.ts#L190):

```TypeScript
function groupMergedInChildren(
  openDineInToday: Transaction[],
  activeOrders: Transaction[],
): MergedInGroup[] {
  const targetStandaloneOrderIds = new Set(activeOrders.map((order) => order.id))
  const mergedInChildren = openDineInToday.filter(
    (transaction) =>
      transaction.mergedIntoId !== null && targetStandaloneOrderIds.has(transaction.mergedIntoId),
  )

  const groups: MergedInGroup[] = []
  for (const child of mergedInChildren) {
    if (child.tableNumber === null) {
      continue
    }
    const existingGroup = groups.find((group) => group.tableNumber === child.tableNumber)
    if (existingGroup) {
      existingGroup.orders.push(child)
    } else {
      groups.push({
        tableNumber: child.tableNumber,
        orders: [child],
      })
    }
  }
  // ... groups & orders diurut by nomor meja / waktu
  return groups
}
```

Hasilnya `MergedInGroup[]` = `{ tableNumber, orders[] }`. **Inilah jawaban untuk "gabungan
ditampilkan per-meja"**: semua pesanan dari meja sumber yang sama jatuh ke satu grup.

### 2.2 Pisahkan gabungan ANTAR-meja vs SE-meja

[tableStatus.ts:146-162](../../frontend/src/lib/tableStatus.ts#L146):

```TypeScript
const allMergedInGroups = groupMergedInChildren(openDineInToday, activeOrders)
// Gabungan ANTAR-meja (mis. Meja 7 dibayar di Meja 1) -> tetap tampil "Digabung dari Meja X".
const mergedInGroups = allMergedInGroups.filter(
  (group) => group.tableNumber !== selectedTableNumber,
)
// Gabungan SE-meja: pesanan meja ini sendiri yang digabung untuk satu pembayaran.
const sameTableMergedOrders = allMergedInGroups
  .filter((group) => group.tableNumber === selectedTableNumber)
  .flatMap((group) => group.orders)

// Daftar pesanan meja yang menyatu: berdiri-sendiri + se-meja yang digabung, terurut by waktu
const tableOrders = [...activeOrders, ...sameTableMergedOrders].sort((orderA, orderB) =>
  orderA.createdAt.localeCompare(orderB.createdAt),
)
```

* **`mergedInGroups`** → pesanan dari meja LAIN → ditampilkan di blok terpisah "Digabung
  dari Meja X".
* **`sameTableMergedOrders`** → pesanan meja ini sendiri yang digabung → dilebur ke
  `tableOrders` jadi "Pesanan #1, #2" biasa (tak masuk akal menulis "Digabung dari Meja
  diri-sendiri").

### 2.3 Badge "Dibayar sebagian" di level MEJA

[tableStatus.ts:167-171](../../frontend/src/lib/tableStatus.ts#L167):

```TypeScript
const tableLevelPartiallyPaid = activeOrders.some(
  (order) =>
    order.payments.length > 0 &&
    sameTableMergedOrders.some((child) => child.mergedIntoId === order.id),
)
```

### 2.4 CartPanel merender grup gabungan antar-meja

[CartPanel.tsx:380-407](../../frontend/src/components/CartPanel.tsx#L380):

```TSX
{mergedInGroups.map((group) => (
  <div key={group.tableNumber} className="space-y-2">
    <div className="flex items-center justify-between gap-2">
      <p className="text-label text-primary-700 inline-flex items-center gap-1.5">
        <Link2 className="w-3.5 h-3.5" />
        Digabung dari Meja {group.tableNumber}
      </p>
      {canProcessPayment && onUnmergeTable && (
        <button
          type="button"
          onClick={() => onUnmergeTable(group.orders)}
          disabled={isUnmerging}
          // ...
        >
          <Unlink className="w-4 h-4" />
        </button>
      )}
    </div>
    <ActiveOrdersView orders={group.orders} tableLabel={group.tableNumber} />
  </div>
))}
```

`onUnmergeTable(group.orders)` melepas **seluruh** pesanan meja sumber sekaligus (per grup,
bukan per transaksi).

***

## 3. `usePaymentFlow` menghitung tagihan gabungan

Saat tombol Bayar ditekan, `PosPage` mengisi `paymentTransactionId` (= pesanan **induk**) +
`paymentCandidates` (pesanan se-meja lain), lalu `PaymentModal` memanggil
`usePaymentFlow`. Hook ini mengambil **ulang** data dari server (bukan dari keranjang).

### 3.1 Ambil semua pesanan open, pisahkan yang menempel & kandidat

[usePaymentFlow.ts:102-122](../../frontend/src/hooks/usePaymentFlow.ts#L102):

```TypeScript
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
```

* **`mergedFromOpen`** = pesanan yang `mergedIntoId`-nya **sudah** menunjuk ke induk ini
  (gabungan yang sudah tersimpan di DB). Tampil di `MergedSourcesPanel` + bisa dilepas.
* **`candidateTxs`** = pesanan se-meja yang **belum** digabung, ditawarkan lewat checkbox.

Pesanan kandidat yang dibayar bersama — [usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts):

```TypeScript
const selectedCandidateTxs = useMemo(
  () =>
    hasInterTableMerge
      ? candidateTxs                                                          // meja lain digabung -> SEMUA ikut
      : candidateTxs.filter((candidate) => selectedCandidates.has(candidate.id)),
  [candidateTxs, selectedCandidates, hasInterTableMerge],
)
```

> Normalnya = pesanan yang **dicentang** kasir. Tapi kalau ada meja lain yang digabung
> (`hasInterTableMerge`), seluruh meja jadi satu tagihan → **semua** kandidat ikut (centang
> diabaikan, pemilihnya disembunyikan — §3.3, Aturan E). Karena derivasi ini, total +
> `mergeSourceIds` saat bayar selalu mencakup seluruh meja tanpa perlu meng-edit state centang.

### 3.2 Subtotal gabungan = induk + yang sudah menempel + kandidat dicentang

[usePaymentFlow.ts:182-192](../../frontend/src/hooks/usePaymentFlow.ts#L182):

```TypeScript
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
```

> **Penting (penyebab bug di foto lama):** `aggregateSubtotal` di pembayaran pertama
> menjumlah `transaction.subtotal + mergedFromOpen + selectedCandidateTxs` — **hanya yang
> menempel ke induk ini**. Kalau kasir membuka pembayaran pada pesanan yang **bukan**
> induk gabungan (mis. pesanan lain yang dicicil terpisah), `mergedFromOpen` kosong →
> tagihan hanya pesanan itu sendiri, bukan 150rb. Itu sebabnya gabungan + cicilan-terpisah
> di satu meja dilarang (Aturan B).

PB1 + total dihitung dari `aggregateSubtotal` — [usePaymentFlow.ts:198-208](../../frontend/src/hooks/usePaymentFlow.ts#L198):

```TypeScript
const { tax, total, base } = useMemo(
  () => calculatePB1(aggregateSubtotal, effectiveDiscount, taxRate),
  [aggregateSubtotal, effectiveDiscount, taxRate],
)
const sumPayments = useMemo(
  () => (transaction?.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0),
  [transaction],
)
const sisa = Math.max(0, total - sumPayments)
```

### 3.3 Pemilih kandidat (checkbox) di modal

[PaymentModal.tsx:364](../../frontend/src/components/PaymentModal.tsx#L364) — muncul di
**pembayaran pertama** + masih ada kandidat, **DAN belum ada meja lain yang digabung**:

```TSX
{step === 'input' && transaction && isFirstSlice && candidateTxs.length > 0 && !hasInterTableMerge && (
  <PesananPickerPanel
    targetTransaction={transaction}
    candidates={candidateTxs}
    selected={selectedCandidates}
    onToggle={(id) => /* ... toggle Set selectedCandidates ... */}
    onSelectAll={(all) => /* ... centang semua / kosongkan ... */}
    locked={submitting}
  />
)}
```

> **Aturan E (gabung mengunci bayar-sebagian-pesanan):** begitu satu meja LAIN sudah
> digabung (`hasInterTableMerge`), seluruh meja jadi **satu tagihan** — kasir tak boleh lagi
> mencentang-lepas pesanan se-mejanya. Pemilih ini disembunyikan dan `selectedCandidateTxs`
> otomatis berisi **semua** kandidat (lihat §3.2). `hasInterTableMerge` dihitung di
> [usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts) = "ada `mergedFromOpen` dari
> nomor meja berbeda".

***

## 4. Finalize: merge + bayar dalam satu transaksi atomik

**Gabungan kandidat baru benar-benar terjadi saat tekan Bayar**, bukan saat dicentang.

### 4.1 Frontend mengirim `mergeSourceIds`

Bayar penuh — [usePaymentFlow.ts:375-386](../../frontend/src/hooks/usePaymentFlow.ts#L375):

```TypeScript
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
```

Bayar cicilan — diskon & `mergeSourceIds` **hanya** di cicilan pertama
([usePaymentFlow.ts:397-408](../../frontend/src/hooks/usePaymentFlow.ts#L397)):

```TypeScript
addPayMutation.mutate({
  method: selectedMethod.code,
  bank: finalBank,
  amount,
  cashReceived: isCashMethod ? cashReceived : undefined,
  discountAmount: isFirstSlice ? discountAmount : undefined,
  mergeSourceIds: isFirstSlice ? selectedCandidateTxs.map((source) => source.id) : undefined,
})
```

### 4.2 Backend menempel + bayar dalam satu `$transaction`

[transactions.service.ts:934-965](../../backend/src/modules/transactions/transactions.service.ts#L934):

```TypeScript
// Atomic finalize: SEMUA di dalam satu $transaction supaya merge + payment all-or-nothing.
await prisma.$transaction(async (tx) => {
  // Lock parent row to serialize concurrent payments on this Tx.
  await tx.$queryRaw`SELECT id FROM transactions WHERE id = ${transactionId} FOR UPDATE`;

  // (Fix A) Merge candidate sources ke parent ini, atomik dengan payment.
  if (mergeSourceIds.length > 0) {
    const sources = await tx.transaction.findMany({
      where: { id: { in: mergeSourceIds } },
      include: { payments: { select: { id: true } } },
    });
    if (sources.length !== mergeSourceIds.length) {
      throw new AppError('Sebagian pesanan yang digabung tidak ditemukan', 400);
    }
    for (const s of sources) {
      if (s.id === transactionId) throw new AppError('Tidak bisa menggabung transaksi ke dirinya sendiri', 400);
      if (s.status !== TransactionStatus.open) throw new AppError(`Pesanan #${s.id} tidak open, tidak bisa digabung`, 400);
      if (s.mergedIntoId !== null) throw new AppError(`Pesanan #${s.id} sudah digabung ke #${s.mergedIntoId}`, 400);
      // Source dengan pembayaran sebagian dilarang digabung (uangnya raib). Lunasi/hapus dulu.
      if (s.payments.length > 0) {
        throw new AppError(`Pesanan #${s.id} sudah ada pembayaran sebagian, lunasi atau hapus pembayarannya dulu sebelum digabung.`, 400);
      }
    }
    await tx.transaction.updateMany({ where: { id: { in: mergeSourceIds } }, data: { mergedIntoId: transactionId } });
  }

  // Aggregate subtotal (parent + SEMUA merged sources, termasuk yang baru di-merge).
  const mergedFrom = await tx.transaction.findMany({ where: { mergedIntoId: transactionId }, select: { subtotal: true } });
  const aggregateSubtotal = mergedFrom.reduce((sum, m) => sum.add(m.subtotal), existing.subtotal);
  if (aggregateSubtotal.isZero()) throw new AppError('Transaksi tidak punya item, tidak bisa dibayar', 400);
```

Kalau gagal di langkah mana pun, **seluruh** merge + payment ikut rollback → tak ada meja
"nyangkut". Server juga membatasi gabung hanya di pembayaran pertama
([transactions.service.ts:926-929](../../backend/src/modules/transactions/transactions.service.ts#L926)):

```TypeScript
const mergeSourceIds = input.mergeSourceIds ?? [];
if (mergeSourceIds.length > 0 && !isFirstSlice) {
  throw new AppError('Gabung pesanan hanya bisa saat pembayaran pertama', 400);
}
```

***

## 5. Aturan A — tombol Gabung hanya saat bayar 1 meja penuh (`allowCombine`)

> Aturan yang kamu minta: gabung itu **antar-meja**, bukan antar-pesanan di satu meja.
> Jadi tombol "Gabung Meja Lain" **tidak boleh** muncul saat "Bayar Pesanan ini saja".

Mekanismenya: penanda `paymentAllowCombine` mengalir dari handler tombol → `usePosData`
→ `PosPage` → `PaymentModal` → `usePaymentFlow`.

### 5.1 Handler menentukan `allowCombine`

[usePosData.ts:468-491](../../frontend/src/features/pos/usePosData.ts#L468) — tombol **Bayar**
(meja penuh):

```TypeScript
const handlePayTable = () => {
  if (activeOrders.length === 0) return
  const sorted = [...activeOrders].sort((orderA, orderB) => orderA.createdAt.localeCompare(orderB.createdAt))

  // Meja sedang dibayar sebagian -> lanjutkan tagihan itu saja. Tidak boleh gabung.
  const partlyPaidOrder = sorted.find((order) => order.payments.length > 0)
  if (partlyPaidOrder) {
    setPaymentTransactionId(partlyPaidOrder.id)
    setPaymentTableNumber(partlyPaidOrder.tableNumber)
    setPaymentCandidates([])
    setPaymentAllowCombine(false)
    return
  }

  // Belum ada pembayaran sama sekali: gabung semua pesanan meja lalu bayar bersama.
  // Ini SATU-SATUNYA jalur yang boleh menampilkan tombol Gabung Meja Lain.
  const target = sorted[0]!
  const candidates = sorted.slice(1).map((order) => order.id)
  setPaymentTransactionId(target.id)
  setPaymentTableNumber(target.tableNumber)
  setPaymentCandidates(candidates)
  setPaymentAllowCombine(true)
}
```

[usePosData.ts:495-500](../../frontend/src/features/pos/usePosData.ts#L495) — tombol **Bayar
Pesanan ini saja** (per-pesanan):

```TypeScript
const handlePayOrder = (transaction: Transaction) => {
  setPaymentTransactionId(transaction.id)
  setPaymentTableNumber(transaction.tableNumber)
  setPaymentCandidates([])
  // Bayar satu pesanan saja -> tombol Gabung Meja disembunyikan.
  setPaymentAllowCombine(false)
}
```

(`handleSubmitAndPay` "Simpan & Bayar" pesanan baru juga set `false`.)

### 5.2 `showCombineButton` mensyaratkan `allowCombine`

[usePaymentFlow.ts:509-510](../../frontend/src/hooks/usePaymentFlow.ts#L509):

```TypeScript
const showCombineButton =
  allowCombine && tableNumber !== null && !isPaid && (transaction?.payments.length ?? 0) === 0
```

Empat syarat: **(1)** dibuka dari jalur bayar-meja-penuh, **(2)** ada nomor meja (bukan
takeaway), **(3)** belum lunas, **(4)** induk belum punya pembayaran.

### 5.3 Render tombol

[PaymentModal.tsx:342-354](../../frontend/src/components/PaymentModal.tsx#L342):

```TSX
{step === 'input' && (showCombineButton || !modeToggleHidden) && (
  <div className="flex flex-wrap gap-2">
    {showCombineButton && (
      <Button type="button" variant="ghost" size="sm" onClick={() => setCombineOpen(true)}>
        <Link2 className="w-4 h-4" />
        Gabung Meja Lain
      </Button>
    )}
    {!modeToggleHidden && <ModeToggle mode={mode} onChange={setMode} />}
  </div>
)}
```

***

## 6. Aturan B — cicilan mengunci gabung & bayar-per-pesanan

### 6.1 Satu meja, satu cicilan saja (frontend)

[tableStatus.ts:24-27](../../frontend/src/lib/tableStatus.ts#L24):

```TypeScript
export function isPerOrderPayLocked(order: Transaction, ordersOnTable: Transaction[]): boolean {
  const someOrderPartiallyPaid = ordersOnTable.some(isPartiallyPaid)
  return someOrderPartiallyPaid && !isPartiallyPaid(order)
}
```

Begitu satu pesanan dicicil, pesanan LAIN di meja itu dikunci dari bayar-sebagian. Pesanan
yang dicicil itu sendiri tetap boleh dilanjut; pesanan `paid` keluar dari daftar (split
bill tetap jalan). `handlePayTable` di atas juga me-route meja yang sudah punya cicilan ke
pesanan parsialnya tanpa kandidat (§5.1, cabang `partlyPaidOrder`).

### 6.2 Backend menolak gabung kalau sumber/tujuan sudah dicicil

`mergeBills` — guard **tujuan** lalu **sumber**
([transactions.service.ts:1597-1631](../../backend/src/modules/transactions/transactions.service.ts#L1597)):

```TypeScript
if (target.mergedIntoId !== null) {
  throw new AppError('Target sudah merged ke transaksi lain - pilih parent saja', 400);
}
// Target yang sudah ada pembayaran sebagian tidak boleh menerima gabungan.
await assertNotPartiallyPaid(target.id, 'ditambahi gabungan');

const sources = await prisma.transaction.findMany({
  where: { id: { in: input.sourceIds } },
  include: { payments: { select: { id: true } } },
});
// ...
for (const s of sources) {
  if (s.status !== TransactionStatus.open) { /* ... */ }
  if (s.mergedIntoId !== null) { /* ... */ }
  // Source dengan pembayaran sebagian dilarang digabung (uangnya raib dari tagihan).
  if (s.payments.length > 0) {
    throw new AppError(
      `Pesanan #${s.id} sudah ada pembayaran sebagian, lunasi atau hapus pembayarannya dulu sebelum digabung.`,
      400,
    );
  }
}
```

`assertNotPartiallyPaid` — penjaga umum (dipakai juga saat edit/hapus/ubah-varian item),
[transactions.service.ts:565-573](../../backend/src/modules/transactions/transactions.service.ts#L565):

```TypeScript
async function assertNotPartiallyPaid(transactionId: number, action: string): Promise<void> {
  const paymentCount = await prisma.transactionPayment.count({ where: { transactionId } });
  if (paymentCount > 0) {
    throw new AppError(
      `Pesanan #${transactionId} sudah ada pembayaran - tidak bisa ${action}. Hapus pembayarannya dulu atau lunasi.`,
      409,
    );
  }
}
```

> **Catatan keterbatasan:** `assertNotPartiallyPaid(target.id)` mengecek pembayaran di
> transaksi **induk** saja, bukan pesanan saudara se-meja. Pintu masuk gabung yang lebih
> longgar (dari halaman Status Meja) sudah **dihapus** (Aturan D) supaya kombinasi
> cicilan-saudara + gabung tidak bisa dibuat dari UI.

***

## 7. Aturan C — pesanan yang sudah di-merge dibayar via induk

`addPayment` menolak pembayaran langsung ke pesanan anak
([transactions.service.ts:851-856](../../backend/src/modules/transactions/transactions.service.ts#L851)):

```TypeScript
if (existing.mergedIntoId !== null) {
  throw new AppError(
    'Transaksi ini sudah di-merge ke transaksi lain. Bayar via parent.',
    400,
  );
}
```

Di frontend hal ini tak pernah terjadi karena pesanan yang sudah menempel ditampilkan
read-only (dibayar lewat induk di meja tujuan).

***

## 8. Aturan D — gabung hanya dari jendela Pembayaran POS

Fitur Gabung Meja **dihapus dari halaman Status Meja** ([TablesPage.tsx](../../frontend/src/pages/TablesPage.tsx)).
Alasannya: pintu itu memakai `CombineTableModal` mode "pilih tujuan" (`pickTarget`) yang
guard cicilannya hanya menjaga sisi **sumber**, tidak sisi **tujuan** — celah yang bisa
membuat state kacau (meja tujuan punya pesanan dicicil tapi tetap menerima gabungan).

Sekarang satu-satunya jalan menggabung = tombol "Gabung Meja Lain" di jendela Pembayaran
(§5), yang memakai `CombineTableModal` mode "pilih sumber" (`pickSource`) + tunduk pada
`allowCombine` (Aturan A) dan penjaga backend `mergeBills` (Aturan B). Komentar header
[TablesPage.tsx:1-5](../../frontend/src/pages/TablesPage.tsx#L1) sudah mencatat ini.

***

## 9. Lepas gabungan (unmerge)

Frontend — [usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts):

```TypeScript
const unmergeMutation = useMutation({
  // Lepas SATU MEJA penuh: semua pesanan meja itu dilepas sekaligus.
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
```

> **Gabung & lepas sifatnya per-MEJA, bukan per-pesanan.** Di
> [PaymentModal.tsx](../../frontend/src/components/PaymentModal.tsx) panel gabungan dirender
> `MergedTablesSection`: pesanan meja lain dikelompokkan per nomor meja → **satu baris per
> meja** (mis. "Meja 8" dengan total tagihan + jumlah item, tanpa rincian per-`Tx`). Tombol
> lepas mengirim **semua** id pesanan meja itu (`onUnmerge(group.orderIds)`) sehingga sekali
> klik melepas seluruh Meja 8. Header modal juga menghitung **meja berbeda**, bukan jumlah
> transaksi ("+ N meja digabung").

Backend menolak unmerge kalau induk sudah dicicil
([transactions.service.ts:1694](../../backend/src/modules/transactions/transactions.service.ts#L1694)):
*"Target sudah ada pembayaran sebagian. Hapus slice pembayaran dulu sebelum unmerge."* —
efeknya cuma `source.mergedIntoId = null` (pesanan kembali berdiri sendiri).

***

## 10. Ringkasan aturan + file terlibat

| Keadaan pesanan                 | Boleh digabung?               | Boleh dibayar sendiri?  |
| ------------------------------- | ----------------------------- | ----------------------- |
| `open`, belum ada bayar         | ✅                             | ✅                       |
| `open`, sudah dicicil (partial) | ❌ — lunasi / hapus bayar dulu | ✅ — lanjut sampai lunas |
| sudah di-merge ke meja lain     | ❌                             | ❌ — bayar via induk     |
| sudah lunas (`paid`)            | ❌                             | —                       |

| Aturan                            | Penjaga frontend                                                                                                  | Penjaga backend                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A — gabung hanya bayar-meja-penuh | `allowCombine` → `showCombineButton` ([usePaymentFlow.ts:509](../../frontend/src/hooks/usePaymentFlow.ts#L509))   | — (UI-only)                                                                                |
| B — cicilan kunci gabung          | `isPerOrderPayLocked` ([tableStatus.ts:24](../../frontend/src/lib/tableStatus.ts#L24)) + `handlePayTable` routing | `mergeBills` + `addPayment` source/target guard                                            |
| C — bayar via induk               | pesanan menempel read-only                                                                                        | `addPayment` ([:851](../../backend/src/modules/transactions/transactions.service.ts#L851)) |
| D — gabung hanya dari POS         | Status Meja dibersihkan                                                                                           | —                                                                                          |
| E — merged kunci bayar-sebagian-pesanan | `hasInterTableMerge` → pemilih pesanan disembunyikan + `selectedCandidateTxs` = semua kandidat (§3.2/§3.3) | — (UI-only; total tetap dihitung server dari `mergedIntoId`)                                |

| File                                                                                              | Tugas                                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [lib/tableStatus.ts](../../frontend/src/lib/tableStatus.ts)                                       | Hitung status meja, `groupMergedInChildren`, `isPerOrderPayLocked`, `isPartiallyPaid`                   |
| [features/pos/usePosData.ts](../../frontend/src/features/pos/usePosData.ts)                       | Siapkan target bayar + `paymentAllowCombine`                                                            |
| [hooks/usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts)                             | `aggregateSubtotal`, `mergedFromOpen`, `candidateTxs`, finalize (`mergeSourceIds`), `showCombineButton` |
| [components/PaymentModal.tsx](../../frontend/src/components/PaymentModal.tsx)                     | Tombol Gabung, pemilih kandidat, panel gabungan                                                         |
| [components/CombineTableModal.tsx](../../frontend/src/components/CombineTableModal.tsx)           | Pilih meja partner (mode `pickSource` dari Pembayaran)                                                  |
| [components/CartPanel.tsx](../../frontend/src/components/CartPanel.tsx)                           | Render "Digabung dari Meja X" + tombol lepas                                                            |
| [backend transactions.service.ts](../../backend/src/modules/transactions/transactions.service.ts) | `mergeBills`, `addPayment` (merge atomik), `assertNotPartiallyPaid`, `unmerge`                          |

