# Halaman POS — Dokumentasi Lengkap (End-to-End)

Referensi menyeluruh halaman `/pos`: dari view → frontend → service → endpoint →
backend → database, lengkap dengan **nama asli** (file, fungsi, prop, endpoint, tabel,
field). Untuk versi pengantar yang lebih ringan, lihat [halaman-pos.md](halaman-pos.md).

Semua fakta di sini diverifikasi langsung dari kode (frontend + backend + skema Prisma).

---

##  Full Stack

Satu klik tombol "Bayar" melewati 7 layer ini dari atas ke bawah:

```
┌──────────────────────────────────────────────────────────────────────┐
│ 1. VIEW (component React)                                             │
│    pages/POSPage.tsx + components/* (MenuGrid, CartPanel, …)           │
├──────────────────────────────────────────────────────────────────────┤
│ 2. STATE LOKAL (browser)                                              │
│    stores/cartStore.ts (keranjang) · stores/authStore.ts (login+token)│
├──────────────────────────────────────────────────────────────────────┤
│ 3. SERVICE (perantara ke server)                                      │
│    services/transactionService.ts · menuService.ts · shiftService.ts  │
│    → semua lewat lib/api.ts (axios, baseURL '/api', sisip token JWT)  │
├──────────────────────────────────────────────────────────────────────┤
│            ↓  HTTP (mis. POST /api/transactions/:id/payments)         │
├──────────────────────────────────────────────────────────────────────┤
│ 4. ROUTE (backend)  modules/transactions/transactions.routes.ts       │
│    → cek authenticate + requireRole                                   │
├──────────────────────────────────────────────────────────────────────┤
│ 5. CONTROLLER       transactions.controller.ts (handleAddPayment, …)  │
│    → validasi body pakai Zod (transactions.schema.ts)                 │
├──────────────────────────────────────────────────────────────────────┤
│ 6. SERVICE (logika)  transactions.service.ts (addPayment, …)          │
│    → hitung PB1, kurangi stok, ubah status, dll                       │
├──────────────────────────────────────────────────────────────────────┤
│ 7. DATABASE (Prisma → MySQL)                                          │
│    tabel: transactions, transaction_items, transaction_payments, …    │
└──────────────────────────────────────────────────────────────────────┘
```

**Inti yang harus dipegang** (istilah asli + analogi): *page* = **orchestrator**
(sutradara — merakit, bukan kerja detail), *service* = telepon ke server, *route* =
satpam (cek izin), *controller* = resepsionis (cek borang/validasi), *service* backend =
dapur (logika + database). Nama mereka konsisten per modul: `transactions.*`.

---

## View Layer: semua *component* yang tampil di `/pos`

Ini bagian untuk **belajar dari nol**: apa itu *page*, *component*, *primitive*, lalu
pembedahan lengkap tiap *component* di `/pos`. (Istilah teknis sengaja dibiarkan dalam
bahasa Inggris — *render*, *props*, *state*, *layout*, dll — karena itu kosakata aslinya;
penjelasannya yang pakai bahasa Indonesia.)

### 2.1 Tiga tingkat: Page → Component → Primitive

Di React, satu layar tidak ditulis sebagai satu file raksasa. Dia dipecah jadi
potongan-potongan kecil yang bisa dipakai ulang. Ada **3 tingkat**:

```
PAGE          satu layar = satu URL. Tugasnya MERAKIT, bukan menggambar detail.
  │           contoh: POSPage (alamat /pos). Tidak dipakai ulang di tempat lain.
  │
  ├── COMPONENT     potongan tampilan dengan satu tugas, bisa dipakai ulang & punya
  │                 state sendiri. contoh: MenuGrid, CartPanel, PaymentModal.
  │                 Sebuah component bisa dipecah lagi jadi component lebih kecil.
  │       │
  │       └── PRIMITIVE   balok paling kecil & generik, dipakai di SELURUH app
  │                       (bukan cuma /pos). contoh: Button, Input, Badge, Dialog,
  │                       Tabs. Ada di folder design-system/primitives/.
```

**Analogi Lego:**
- *Primitive* = balok Lego standar (Button, Input, Badge) — beli jadi, tinggal pasang.
- *Component* = rakitan dari balok (mis. satu "kartu menu" = gambar + nama + harga + badge).
- *Page* = kendaraan utuh yang merakit semua rakitan tadi jadi satu layar.

**Kenapa dipecah-pecah?** Tiga alasan:
1. **Dipakai ulang** — kartu menu yang sama diulang 30×; cukup ditulis sekali.
2. **Fokus** — tiap file mengurus satu hal, jadi gampang dibaca & dilacak.
3. **Bisa diganti terpisah** — ubah tampilan satu *Button* → semua tombol di app ikut berubah.

**Istilah pendukung yang sering muncul:**

| Istilah | Penjelasan singkat |
|---------|--------------------|
| *render* | Proses React menggambar component jadi tampilan di layar. |
| *props* | "Titipan" dari induk ke anak: data + fungsi. Searah (induk → anak). |
| *state* | Data yang bisa berubah & diingat (mis. keranjang, metode bayar terpilih). |
| *callback* | *props* berupa fungsi. Anak memanggilnya untuk "lapor ke atas" (mis. `onMenuClick`). |
| *presentational* | Component "polos": cuma terima *props* + tampilkan; tidak menelepon server sendiri. |
| *modal* / *dialog* | Jendela mengambang di atas layar (mis. PaymentModal, VariantPickerModal). |
| *layout* | Pengaturan posisi (kiri/kanan, header/footer, grid). |

> Pola penting di `/pos`: hampir semua component-nya **presentational**. Mereka tidak
> mengeksekusi apa-apa sendiri — saat tombol ditekan, mereka memanggil *callback* yang
> dikirim POSPage (mis. `onUpdateQty`, `onPay`). Yang benar-benar bekerja (panggil server,
> ubah keranjang) selalu ada di **POSPage**. Jadi kalau mau cari "apa yang terjadi saat
> tombol X ditekan", lacak *callback*-nya naik ke POSPage.

### 2.2 Component tree `/pos` (lengkap, sampai potongan terkecil)

```
POSPage  (page — merakit semuanya, pegang semua state & mutation)
│
├── Shift Gate (tampil MENGGANTIKAN layar input bila shift bermasalah)
│     ├── ShiftGate            → 0 atau 2+ shift aktif (di dalam POSPage.tsx)
│     ├── OverdueShiftGate     → 1 shift tapi sudah basi (kemarin belum ditutup)
│     └── OpenShiftDialog      → dialog form "Buka Kasir"
│
├── Header  (custom di POSPage.tsx)
│     ├── IconButton (panah Kembali, hanya mobile)
│     ├── judul "Input Order"
│     └── caption shift ("Shift pagi · Budi")
│
├── MenuGrid  (kolom kiri/utama)
│     ├── Input            → kotak cari menu (di-debounce 180ms)
│     ├── Tabs             → tab kategori (segmented, bisa di-scroll)
│     ├── kartu menu × N   → tiap kartu = <button> berisi:
│     │       ├── <img> foto menu  (atau ikon UtensilsCrossed bila kosong)
│     │       ├── nama menu
│     │       ├── harga
│     │       ├── Badge "kind"   (Varian / Paket)
│     │       └── Badge stok     (Habis / Sisa N / N)
│     ├── Skeleton         → kerangka abu-abu saat data masih dimuat
│     └── EmptyState       → "menu tidak ditemukan" saat hasil cari kosong
│
├── CartPanel  (kolom kanan di desktop; di mobile dibungkus Sheet + tombol FAB)
│     ├── Header: ikon ShoppingBag + "Pesanan" + Badge jumlah item
│     ├── Tabs: Dine-in / Takeaway  (segmented)
│     ├── Table picker: grid <button> meja 1–9   (hanya saat Dine-in)
│     │
│     ├── BAGIAN TENGAH — berganti isi sesuai keadaan ("wajah"):
│     │     ├─ [wajah INPUT] daftar CartItemRow   ← keranjang yang masih diketik
│     │     │       (CartItemRow = sub-component di dalam CartPanel.tsx)
│     │     ├─ [wajah VIEW dine-in] ActiveOrdersView   ← pesanan sudah tersimpan
│     │     ├─ [wajah VIEW takeaway] ActiveTakeawaysView
│     │     └─ [kosong] EmptyState
│     │
│     └── Footer: Subtotal + catatan PB1 + tombol aksi (Button, berubah per wajah:
│           Simpan/Bayar · Tambah Pesanan/Bayar · Batal/Submit · Submit-saja utk waiter)
│
├── VariantPickerModal  (Dialog — muncul saat klik menu kind Varian/Paket)
│     ├── [mode Varian] OptionGrid per grup (tombol pilihan) + harga + tombol confirm
│     └── [mode Paket]  component tetap (read-only) + slot pilihan (OptionGrid)
│                       + NestedVariantLoader (kalau slot menunjuk menu bervarian)
│
└── PaymentModal  (Dialog — muncul saat tekan "Bayar")
      ├── PesananPickerPanel   → centang pesanan tetangga utk dibayar bareng
      ├── ModeToggle           → "Bayar Penuh" / "Bayar Sebagian" (split)
      ├── MethodGrid           → pilih metode (tunai/QRIS/EDC/transfer)
      ├── Combobox bank        → muncul bila metode butuh bank
      ├── CashTenderInput      → uang diterima + tombol cepat → hitung kembalian
      ├── [step review] PaymentReview → rincian read-only sebelum konfirmasi
      └── [layar sukses] ReceiptPreview (struk di layar) + "Simpan Struk" + "Selesai"
```

### 2.3 Pembedahan detail tiap bagian

#### Header (bukan file sendiri — ditulis langsung di `POSPage.tsx`)
Bar putih di atas kolom menu. Isinya: `IconButton` panah kembali (hanya mobile), judul
**"Input Order"**, dan caption shift aktif (`Shift {type} · {cashierName}`). Tidak ada
logika — murni penanda konteks.

#### `MenuGrid` — daftar menu yang bisa diklik
Dipecah jadi: kotak cari (`Input`, di-*debounce* 180ms supaya tidak nge-*filter* tiap
ketikan), tab kategori (`Tabs` segmented — kategori terlaris di kiri), lalu **kartu menu**.
Tiap kartu adalah satu `<button>` berisi: foto (`<img src={menu.imageUrl}>` atau ikon
`UtensilsCrossed`), nama, harga, `Badge` jenis (Varian/Paket), dan `Badge` stok
(Habis/Sisa N/N untuk menu `stockType='portion'`). Saat klik → memanggil `onMenuClick(menu)`.
Menu habis → tombol *disabled*. Saat loading tampil `Skeleton`; saat hasil cari kosong tampil `EmptyState`.

#### `CartPanel` — panel kanan dengan **2 wajah**
Bagian tetap: header ("Pesanan" + `Badge` jumlah), `Tabs` Dine-in/Takeaway, dan grid meja
1–9 (saat Dine-in). Bagian tengahnya berganti isi:
- **Wajah input** (sedang mengetik pesanan) → daftar `CartItemRow`.
- **Wajah view dine-in** (pesanan sudah tersimpan) → `ActiveOrdersView`.
- **Wajah view takeaway** → `ActiveTakeawaysView`.
- Kosong → `EmptyState`.

Footer berisi Subtotal + tombol aksi yang **berubah sesuai wajah** (Simpan/Bayar, Tambah
Pesanan/Bayar, Batal/Submit, atau cuma Submit untuk *waiter*). Di mobile, CartPanel
disembunyikan dan dibuka lewat tombol melayang (FAB `IconButton`) → muncul dalam `Sheet`.

##### `CartItemRow` (sub-component di dalam `CartPanel.tsx`)
Satu kartu item di keranjang **sebelum disimpan**. Isinya: nama, `variantLabel`,
`harga × qty`, deretan `Badge` (pilihan paket / preference), editor catatan
(`Input` saat diedit), subtotal, lalu baris kontrol: `IconButton` `−`, angka qty,
`IconButton` `+`, dan `IconButton` 🗑️. Semua tombol mengubah `cartStore` (lokal, tanpa server).

##### `ActiveOrdersView` — pesanan dine-in yang sudah tersimpan
Dipecah jadi **PesananGroup** per `Transaction` (judul "Pesanan #1, #2…" + jam + "Tx #id").
Tiap grup berisi **PesananItem** (baris item). Mode baca = ringkas; mode edit menambah
kontrol `−/+` qty, 🗑️ hapus, editor catatan, dan tombol **"Ubah varian"** (ikon `Replace`).
Di bawah tiap grup ada tombol **"Bayar Pesanan ini saja"**. Semua tombol memanggil
*callback* (`onUpdateQty`, `onDeleteItem`, `onEditVariant`, `onPayOrder`) → tiap aksi
langsung ke server (beda dengan CartItemRow yang lokal).

##### `ActiveTakeawaysView` — takeaway yang sudah tersimpan
Mirip, tapi **per-Tx** (tidak digabung seperti meja): satu **TakeawayCard** per transaksi,
judul "#id Takeaway", tiap kartu punya tombol **"Bayar"** sendiri. Bedanya dengan
ActiveOrdersView: **tidak ada** tombol "Ubah varian" dan tidak ada bayar-gabungan.

#### `VariantPickerModal` — pilih varian / isi paket
`Dialog` yang isinya digerakkan oleh `menu.kind`:
- **Varian**: tiap grup opsi ditampilkan sebagai `OptionGrid` (kumpulan tombol pilihan);
  kombinasi pilihan dicocokkan ke daftar varian → harga muncul → tombol confirm.
- **Paket**: component tetap ditampilkan read-only (ikon `Check`), tiap slot pilihan jadi
  `OptionGrid`; jika sebuah slot menunjuk menu yang punya varian, dia membuka
  `NestedVariantLoader` (picker varian bertingkat). Harga = `harga paket + upcharge`.

Hasil pilihan dikembalikan ke POSPage lewat `onConfirm` (objek `VariantPickResult`).

#### `PaymentModal` — proses pembayaran
`Dialog` paling kompleks. Potongannya: panel pilih pesanan tetangga
(`PesananPickerPanel`), toggle mode (`ModeToggle` penuh/sebagian), grid metode
(`MethodGrid`), `Combobox` bank (bila perlu), input uang tunai (`CashTenderInput` →
kembalian), input nominal untuk mode *split*, lalu **2 langkah**: `input` → `review`
(`PaymentReview`, rincian read-only) → konfirmasi. Setelah lunas, tampil **layar sukses**
berisi `ReceiptPreview` (struk di layar) + tombol "Simpan Struk" (PDF) + "Selesai".

#### Shift Gate — `ShiftGate`, `OverdueShiftGate`, `OpenShiftDialog`
Tampil **menggantikan** seluruh layar input ketika kondisi shift belum benar. `ShiftGate`
(ditulis di dalam `POSPage.tsx`) menangani kasus 0 dan 2+ shift aktif; `OverdueShiftGate`
untuk shift basi; `OpenShiftDialog` adalah `Dialog` form buka kasir (pilih pagi/malam +
modal awal).

### 2.4 Ringkasan: dipakai ulang? mandiri panggil server?

| Component | File | Panggil server sendiri? | Dipakai ulang di luar /pos? |
|-----------|------|:----:|:----:|
| POSPage | `pages/POSPage.tsx` | ✅ (React Query) | ❌ (1 page = 1 URL) |
| MenuGrid | `components/MenuGrid.tsx` | ❌ presentational | ❌ khusus POS |
| VariantPickerModal | `components/VariantPickerModal.tsx` | ⚠️ impor `menuService` (lazy-fetch detail) | ❌ khusus POS |
| CartPanel | `components/CartPanel.tsx` | ❌ (pakai `cartStore`) | ❌ khusus POS |
| CartItemRow | di dalam `CartPanel.tsx` | ❌ lokal | ❌ (sub-component) |
| ActiveOrdersView | `components/ActiveOrdersView.tsx` | ❌ presentational | ❌ khusus POS |
| ActiveTakeawaysView | `components/ActiveTakeawaysView.tsx` | ❌ presentational | ❌ khusus POS |
| PaymentModal | `components/PaymentModal.tsx` | ✅ (React Query) | dipakai juga di Riwayat |
| ReceiptPreview | `components/ReceiptPreview.tsx` | ❌ presentational | dipakai juga di Riwayat |
| OpenShiftDialog | `components/OpenShiftDialog.tsx` | ✅ | dipakai juga di Dashboard kasir |
| OverdueShiftGate | `components/OverdueShiftGate.tsx` | ❌ presentational | dipakai juga di Dashboard kasir |
| Primitive (Button, Input, Badge, Dialog, Tabs, Sheet, Combobox, EmptyState, Skeleton, …) | `design-system/primitives/` | ❌ | ✅ di SELURUH app |

---

## Bagian 3 — Model data & relasi (database)

Tabel-tabel yang dipakai alur POS dan hubungannya. Nama field = nama asli Prisma.

### Rantai utama

```
Shift ──punya banyak──► Transaction ──punya banyak──► TransactionItem ──punya banyak──► TransactionItemSelection
                             │                                  │
                             │                                  └──milik──► Menu (menuId), MenuVariant (variantId)
                             ├──punya banyak──► TransactionPayment
                             └──self (merge)──► Transaction   (mergedIntoId → id, relasi "MergeBill")

Shift ──punya satu──► Settlement   (1:1, mengunci hari → tidak bisa void/edit)
```

### Tabel inti & field penting

| Tabel (model) | Field kunci | Arti |
|---------------|-------------|------|
| `Transaction` (`transactions`) | `status` (open/paid/void), `orderType` (dineIn/takeaway), `tableNumber`, `shiftId`, `createdById`, `mergedIntoId`, `subtotal`, `discountAmount`, `taxAmount`, `taxBorneAmount`, `total`, `paidAt`, `voidedAt` | Header 1 pesanan |
| `TransactionItem` (`transaction_items`) | `transactionId`, `menuId`, `qty`, `unitPrice` (snapshot harga), `unitCost` (snapshot modal), `subtotal`, `variantId`, `notes` | 1 baris item |
| `TransactionItemSelection` (`transaction_item_selections`) | `transactionItemId`, `groupOrSlotLabel`, `chosenLabel`, `targetMenuId`, `targetVariantId`, `isPreference` | Pilihan slot paket / preference per item |
| `TransactionPayment` (`transaction_payments`) | `transactionId`, `method`, `bank`, `amount`, `recordedById` | 1 *slice* pembayaran (split tender) |
| `Menu` (`menus`) | `kind` (simple/variant/paket), `stockType` (portion/linked/nonStock), `price`, `cost`, `imageUrl`, `posVisible` | Katalog |
| `PortionStock` / `PortionMovement` | `currentQty` / `reason` (order/refundVoid), `qtyBefore`, `qtyAfter` | Stok + jejak audit stok |
| `Shift` (`shifts`) | `type` (pagi/malam), `date`, `openingCash`, `closedAt`, `activeMarker` | Sesi kasir |
| `PaymentMethod` (`payment_methods`) | `code` (unik), `requiresBank`, `allowDineIn`, `allowTakeaway`, `isActive` | Master metode bayar |

### Dua hal yang sering disalahpahami (penting!)

1. **`TransactionPayment.method` & `.bank` itu TEKS, bukan FK.** Nilai `method`
   dicocokkan ke `PaymentMethod.code` **di kode service** (bukan relasi database).
   Jadi di ERD jangan tarik garis FK solid dari payment ke `PaymentMethod`.
2. **Tidak ada kolom `businessDate`/`businessDay`.** "Hari bisnis" memakai
   `Shift.date` dan `Settlement.date`. Logika jendela hari ada di kode (service), bukan kolom.

---

## Bagian 4 — Daftar endpoint POS (route → controller → service → tabel)

Semua di `backend/src/modules/transactions/`. Urutan tetap:
**route → controller → service → Prisma**. Frontend memanggilnya lewat
`transactionService.*` (file `frontend/src/services/transactionService.ts`).

| Dipakai untuk | Endpoint | Controller (handler) | Service (fungsi) | Boleh |
|---------------|----------|----------------------|------------------|-------|
| Buat pesanan baru | `POST /transactions` | `handleCreate` | `createTransaction` | semua login |
| Tambah item ke pesanan | `POST /transactions/:id/items` | `handleAddItems` | `addItems` | semua login |
| Ubah qty/catatan item | `PATCH /transactions/:id/items/:itemId` | `handleUpdateItem` | `updateTransactionItem` | semua login |
| Hapus item | `DELETE /transactions/:id/items/:itemId` | `handleDeleteItem` | `deleteTransactionItem` | semua login |
| Ubah varian/paket item | `PATCH /transactions/:id/items/:itemId/variant` | `handleChangeItemVariant` | `changeTransactionItemVariant` | semua login |
| **Bayar (tambah slice)** | `POST /transactions/:id/payments` | `handleAddPayment` | `addPayment` | **owner + kasir** |
| Hapus slice bayar | `DELETE /transactions/:id/payments/:paymentId` | `handleRemovePayment` | `removePayment` | owner + kasir |
| Batalkan transaksi | `POST /transactions/:id/void` | `handleVoid` | `voidTransaction` | owner + kasir |
| Gabung meja | `POST /transactions/merge` | `handleMerge` | `mergeBills` | owner + kasir |
| Lepas gabung | `POST /transactions/:id/unmerge` | `handleUnmerge` | `unmergeBill` | owner + kasir |
| Lihat 1 pesanan (detail) | `GET /transactions/:id` | `handleDetail` | `getTransactionById` | semua login |
| Lihat daftar | `GET /transactions` | `handleList` | `listTransactions` | semua login |
| Lihat pesanan 1 meja | `GET /transactions/table/:tableNumber` | `handleListByTable` | `listTransactionsByTable` | semua login |

Endpoint menu/shift yang juga dipakai `/pos`:

| Dipakai untuk | Endpoint | Service frontend |
|---------------|----------|------------------|
| Ambil daftar menu (+ stok + populer) | `GET /menus` | `menuService.list({ activeOnly, includeStock, includePopularity })` |
| Detail menu (varian/paket) | `GET /menus/:id` | `menuService.detail(id)` |
| Upload foto menu | `POST /menus/upload-image` | `menuService.uploadImage(file, name)` |
| Shift aktif (Shift Gate) | `GET /shifts/active` | `shiftService.getActiveShifts()` |
| Buka kasir | `POST /shifts/open` | `shiftService.openShift({ type, openingCash })` |

---

## Bagian 5 — Alur lengkap per skenario (jejak sampai ke nama)

### 5.1 Buka `/pos` → Shift Gate

`POSPage` menjalankan `useQuery(['shifts','active'])` → `shiftService.getActiveShifts()`
→ `GET /shifts/active` (di-refresh tiap 25 detik). Lalu menentukan:

- `activeShifts.length === 0` atau `>= 2` → render **`ShiftGate`** (kasir bisa "Buka
  Kasir" → `OpenShiftDialog`).
- 1 shift tapi `shift.isOverdue === true` → render **`OverdueShiftGate`** (arahkan
  tutup/setor; ada juga "Selesaikan pesanan di Riwayat" → `/history?status=open&date=…`).
- 1 shift sehat → layar input tampil.

> Backend tak butuh `shiftId` dari frontend. Saat order/bayar, service memanggil
> `resolveActiveShift()` yang membaca `prisma.shift` dengan `activeMarker === 1`.

### 5.2 Pilih menu (MenuGrid → POSPage)

`MenuGrid` merender kartu dari `menus`, kelompok per kategori, filter cari (debounce
180ms), badge stok untuk `stockType==='portion'` (Habis / Sisa N / N) dan badge
`kind` (Varian/Paket). Klik kartu → `onMenuClick(menu)`. Di POSPage, `handleMenuClick`:

```
handleMenuClick(menu):
  kind === 'variant' | 'paket'  → setPickerMenu(menu)  → buka VariantPickerModal
  kind === 'simple'             → cart.addItem({...})   (langsung ke keranjang lokal)
```

**VariantPickerModal** mengembalikan `VariantPickResult` lewat `onConfirm`:
`{ menuId, unitPrice, displayLabel, variantId?, variantLabel?, paketChoices?, preferences? }`.
- Mode **variant**: pilih opsi tiap grup → cocokkan ke `variants[].optionIds` (harus
  sama persis) → `unitPrice = matchedVariant.price`.
- Mode **paket**: isi tiap slot `choice`; `unitPrice = menu.price + Σ upcharge`.
- `preferences` = grup `affectsVariant=false` (mis. Suhu dingin/panas; tak ubah stok/harga).

`handlePickerConfirm(result)` lalu memanggil `cart.addItem(...)`. **Semua masih lokal.**

### 5.3 Keranjang lokal (cartStore)

Item tampil sebagai `CartItemRow` di CartPanel. Tombol `+`/`−`/🗑️/catatan memanggil
`updateQty` / `removeItem` / `updateNotes` dari `useCartStore` — **tanpa server**.
Disimpan sementara di `localStorage` (key `pos-cart-v2`) supaya tak hilang saat refresh.

### 5.4 Simpan → menjadi transaksi nyata

Tekan **Simpan** (`handleSubmit`) atau **Bayar** (`handleSubmitAndPay`). Keduanya:

```
buildCreatePayload()  → { orderType, tableNumber?, items:[{menuId, qty, variantId?,
                          paketChoices?, preferences?, notes?}] }   (TANPA shiftId)
   │ createMutation.mutate(payload)
   ▼
transactionService.create(payload)  →  POST /transactions
   ▼
handleCreate (controller)  →  validasi createTransactionSchema (Zod)
   ▼
createTransaction(userId, input)  (service):
   1. resolveActiveShift('order baru')          → shift dengan activeMarker=1 (else 409)
   2. cek staleness (getShiftWindow + isShiftStale)  → shift kemarin belum ditutup? 409
   3. validasi orderType vs tableNumber          → dineIn wajib meja; takeaway tanpa meja
   4. prisma.$transaction:
        buildMenuGraph(tx)                        → peta menu+varian+paket
        resolveItems(tx, graph, items)            → set unitPrice, upcharge, unitCost,
                                                     hitung deductions stok, susun selections
        tx.transaction.create({ status:'open', subtotal/total = 0 })
        persistItemsAndDecrement(...)             → tulis transactionItem + selections,
                                                     portionStock.decrement + portionMovement(order)
        recomputeSubtotal(...)                    → Σ item.subtotal → transaction.subtotal
   5. return getTransactionById(id)
```

Tabel tersentuh: `transaction`, `transaction_items`, `transaction_item_selections`,
`portion_stock`, `portion_movements`. Setelah sukses, keranjang dikosongkan
(`cart.clearItems()`) dan CartPanel ganti wajah ke **ActiveOrdersView**.

> Catatan: **stok dikurangi saat SIMPAN** (bukan saat bayar). PB1/total masih 0 di sini;
> total baru dihitung saat pembayaran pertama (lihat 5.6).

### 5.5 Edit pesanan yang SUDAH tersimpan (ActiveOrdersView)

Beda dari keranjang — tiap aksi langsung ke server lewat callback POSPage → mutation:

| Tombol di ActiveOrdersView | Callback | Mutation → endpoint | Yang terjadi di backend |
|---|---|---|---|
| `+`/`−` qty | `onUpdateQty` | `updateItemMutation` → `PATCH …/items/:itemId` | `updateTransactionItem`: sesuaikan stok delta + recompute subtotal |
| Catatan | `onUpdateNotes` | `PATCH …/items/:itemId` | update notes (tak sentuh stok) |
| 🗑️ hapus | `onDeleteItem` (confirm dulu) | `deleteItemMutation` → `DELETE …/items/:itemId` | `deleteTransactionItem`: kembalikan stok; **auto-void** bila item habis |
| Ubah varian | `onEditVariant` | buka `VariantPickerModal` (pre-fill `initialItem`) → `changeVariantMutation` → `PATCH …/items/:itemId/variant` | `changeTransactionItemVariant`: balik stok lama → pasang stok baru + update harga/cost |
| Bayar pesanan ini | `onPayOrder` | set `paymentTxId` → buka PaymentModal | (lihat 5.6) |

### 5.6 Bayar (PaymentModal)

```
Tekan "Bayar"
   │ POSPage: handlePayTable() (dine-in, kumpulkan candidate utk merge)
   │          / handlePayOrder() (per-Tx)  → set paymentTxId/Candidates
   ▼
PaymentModal terbuka  (props: transactionId, tableNumber, candidateSourceIds, onClose, onSuccess)
   │ - pilih Pesanan tetangga utk dibayar bareng (PesananPickerPanel) — opsional
   │ - mode: 'single' (bayar penuh) / 'split' (bayar sebagian, beberapa slice)
   │ - pilih metode (MethodGrid dari master payment_methods aktif)
   │ - bila requiresBank → pilih bank (Combobox)
   │ - bila code === 'cash' → CashTenderInput: uang diterima → Kembalian = diterima − tagihan
   │ - step 'input' → step 'review' (lihat rincian) → "Konfirmasi & Bayar"
   ▼
transactionService.addPayment(id, { method, bank?, amount, discountAmount?, mergeSourceIds? })
   ▼
POST /transactions/:id/payments   →  handleAddPayment  →  addPayment (service):
   1. cek Tx open + bukan anak merge (mergedIntoId null)
   2. lookup paymentMethod by code; validasi requiresBank/bank + allowDineIn/allowTakeaway
   3. (slice pertama) merge atomik: updateMany mergedIntoId = id untuk mergeSourceIds
   4. aggregateSubtotal = Σ subtotal anak-merge + subtotal sendiri
   5. PB1 = computePb1(base, {taxEnabled, taxRate, taxChargedToCustomer})   (file pb1.ts)
   6. transactionPayment.create({ method, bank, amount, recordedById })
   7. bila Σ amount ≥ total → status → 'paid' + paidAt + re-stamp shiftId;
        cascade anak-merge → 'paid' (total/tax/diskon di-nol-kan, item tetap)
```

Tabel tersentuh: `transaction`, `transaction_payments` (baca `payment_methods`, `app_settings`).

**Aturan PB1 (`computePb1`):**
- `taxEnabled = false` → `taxAmount = 0`, `total = subtotal − diskon`.
- `enabled` + ditagih ke pelanggan → `taxAmount = pb1`, `total = base + pb1`.
- `enabled` + ditanggung resto → `taxBorneAmount = pb1`, `total = base` (default Monosuko: PB1 OFF/ditanggung).

**Struk:** layar SUKSES menampilkan `ReceiptPreview`, sumber barisnya `buildReceiptRows`
(`lib/receipt.ts`) — **sama persis dengan PDF** (`generateReceiptPdf`, tombol "Simpan
Struk", nota 58mm). Kembalian bersifat **tampilan saja** (ephemeral): backend menyimpan
`amount = total`, bukan uang fisik diterima; cetak ulang dari Riwayat tak menampilkan kembalian.

### 5.7 Void / hapus

`voidTransaction`: tolak bila hari sudah ada `settlement` (segel hari, 409); kembalikan
stok semua item (`portionStock.increment` + `portionMovement` reason `refundVoid`); lepas
anak-merge (`mergedIntoId = null`); set `status='void'` + `voidedAt`. Hapus item terakhir
juga otomatis mem-void transaksi.

---

## Bagian 6 — Aturan bisnis kunci (ringkas, bernama)

| Aturan | Cara kerja (nama asli) |
|--------|------------------------|
| **Resolusi shift otomatis** | `resolveActiveShift()` membaca `prisma.shift` `activeMarker === 1`. 0 → 409, 2+ → 409. Frontend tak kirim `shiftId`. |
| **Stok** | Dikurangi saat item dibuat (`portionStock.decrement` + `portionMovement` reason `order`); dikembalikan saat void/hapus/turun-qty/ganti-varian (reason `refundVoid`). Tiap perubahan tercatat `qtyBefore`/`qtyAfter`. |
| **Subtotal** | `recomputeSubtotal` = Σ `transactionItem.subtotal` (item `subtotal = unitPrice × qty`). |
| **PB1 / total** | Dihitung saat **slice bayar pertama** via `computePb1` (`pb1.ts`). Disimpan ke `taxAmount`/`taxBorneAmount`/`total`. |
| **Merge bill** | Lewat self-ref `mergedIntoId`. Bisa via `mergeBills` (endpoint terpisah) atau **atomik** di `addPayment` (`mergeSourceIds`, slice pertama). |
| **Status `paid` (cascade)** | Saat Σ payment ≥ `total`: parent → `paid` + re-stamp `shiftId`; lalu anak-merge → `paid` dengan total/tax/diskon = 0. |
| **Void** | Reverse stok + lepas anak + `status='void'`. Diblok bila hari sudah di-`settlement`. |
| **Izin bayar** | `POST /:id/payments` dijaga `requireRole(owner, cashier)` → waiter ditolak di server, dan tombol "Bayar" disembunyikan di UI (`canProcessPayment`). |
| **Token JWT** | `lib/api.ts` menyisipkan `Authorization: Bearer <token>` dari `authStore`; respons 401 → logout + redirect `/login`. |

---

## Bagian 7 — Indeks nama lengkap (file → tanggung jawab)

### Frontend (`frontend/src/`)

| File | Tanggung jawab |
|------|----------------|
| `pages/POSPage.tsx` | Orchestrator /pos: query data, semua mutation, shift gate, rangkai component |
| `components/MenuGrid.tsx` | Grid menu + filter + badge stok/kind; lapor `onMenuClick` |
| `components/VariantPickerModal.tsx` | Pilih varian / isi paket / preference; balikkan `VariantPickResult` |
| `components/CartPanel.tsx` | Panel kanan; `CartItemRow` (keranjang) + pilih wajah input/view |
| `components/ActiveOrdersView.tsx` | Pesanan dine-in tersimpan (#1, #2…), edit per item, bayar per Pesanan |
| `components/ActiveTakeawaysView.tsx` | Takeaway tersimpan, per-Tx, tombol Bayar sendiri |
| `components/PaymentModal.tsx` | Bayar: single/split, kembalian, review, struk |
| `components/ReceiptPreview.tsx` + `lib/receipt.ts` | Tampilan + PDF struk (`buildReceiptRows`, `generateReceiptPdf`) |
| `components/OpenShiftDialog.tsx` | Form buka kasir / serah-terima |
| `components/OverdueShiftGate.tsx` | Blocking screen: shift basi |
| `stores/cartStore.ts` | Keranjang lokal (`addItem`, `updateQty`, `removeItem`, `clearItems`) |
| `stores/authStore.ts` | User login + token JWT |
| `services/transactionService.ts` | Semua panggilan endpoint `/transactions` |
| `services/menuService.ts` | `/menus` (list, detail, uploadImage) |
| `services/shiftService.ts` | `/shifts` (getActiveShifts, openShift, …) |
| `lib/api.ts` | Axios bersama: baseURL `/api`, sisip token, tangani 401 + pesan error |

### Backend (`backend/src/modules/transactions/`)

| File | Tanggung jawab |
|------|----------------|
| `transactions.routes.ts` | Daftar endpoint + penjaga `authenticate` / `requireRole` |
| `transactions.controller.ts` | Handler (`handleCreate`, `handleAddPayment`, …): baca request, panggil service |
| `transactions.service.ts` | Logika + database (`createTransaction`, `addPayment`, `voidTransaction`, …) |
| `transactions.schema.ts` | Validasi Zod (`createTransactionSchema`, `addPaymentSchema`, …) |
| `modules/menus/menus.upload.ts` | Terima foto → resize 800px + WebP (sharp) → simpan `frontend/public/menu/` |
| `prisma/schema.prisma` | Definisi tabel + relasi |

---

## Lampiran — alur 1 baris (untuk ditempel di kepala)

```
PILIH MENU   : MenuGrid.onMenuClick → POSPage.handleMenuClick → (VariantPickerModal) → cartStore.addItem
SIMPAN       : CartPanel "Simpan" → POSPage.handleSubmit → transactionService.create → POST /transactions
               → handleCreate → createTransaction → [shift, stok, item, subtotal] → DB
EDIT (open)  : ActiveOrdersView.onUpdateQty/onDeleteItem/onEditVariant → PATCH/DELETE …/items/:itemId[/variant]
BAYAR        : CartPanel/ActiveOrdersView "Bayar" → PaymentModal → transactionService.addPayment
               → POST /:id/payments → handleAddPayment → addPayment → [PB1, merge, slice, status paid] → DB
```
