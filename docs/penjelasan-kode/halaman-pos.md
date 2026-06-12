# Halaman `/pos` — Penjelasan Kode

Halaman tempat kasir/waiter **memasukkan pesanan dan menerima pembayaran**.
Dokumen ini menelusuri dari awal sampai akhir: pilih menu → keranjang → simpan
jadi transaksi → bayar. Ditulis sesederhana mungkin.

> 📘 Butuh detail teknis lengkap (nama fungsi backend, daftar endpoint, model database,
> jejak sampai ke tabel)? Lihat **[pos-detail-lengkap.md](pos-detail-lengkap.md)**.
> Dokumen ini cukup untuk paham gambaran besarnya dulu.

---

## 0. Satu paragraf gambaran besar

File utamanya satu: **`POSPage.tsx`** (di `frontend/src/pages/`). Anggap dia
**sutradara** — dia sendiri hampir tidak menggambar apa-apa. Tugasnya: ambil data
(menu, shift, pesanan), lalu menaruh semua component di tempatnya dan
menyambungkan tombol-tombolnya. Component yang dia atur ada 4 yang utama:

```
POSPage  (orchestrator /pos)
  ├── MenuGrid ............ daftar menu yang bisa diklik (kiri/atas)
  ├── CartPanel .......... panel keranjang + daftar pesanan (kanan/bawah)
  ├── VariantPickerModal . muncul kalau menu punya varian/paket
  └── PaymentModal ....... muncul saat tekan "Bayar"
```

---

## 1. Peta semua bagian di layar `/pos`

Begini layar `/pos` dipetakan ke component-nya:

```
┌─────────────────────────────────┬──────────────────────────────┐
│  Input Order   Shift pagi · Budi │  🛍 Pesanan      [3 item]     │
│  ┌──────── MenuGrid ──────────┐  │  [ Dine-in | Takeaway ]      │
│  │ [Nasi] [Ayam] [Teh] [Es..] │  │  Pilih meja  [1][2]..[9]     │
│  │ [Paket][Soto] [Kopi][...]  │  │ ┌──────────────────────────┐ │
│  │  ← tiap kotak = 1 menu     │  │ │ Paket C        Rp 40.000 │ │
│  │     (klik = tambah)        │  │ │ [−] 1 [+]            🗑️   │ │ ← CartItemRow
│  └────────────────────────────┘  │ └──────────────────────────┘ │   (1 per item)
│                                  │  ...kartu item lain...        │
│         ⬑ bagian KIRI            │  Subtotal        Rp 80.000   │
│                                  │  [ Simpan ]   [ Bayar ]      │
│                                  │  ⬑ semua ini = CartPanel      │
└─────────────────────────────────┴──────────────────────────────┘
```

Daftar lengkap component di `/pos` dan tugasnya:

| Component | File | Tugasnya | Nyambung ke *backend*? |
|----------|------|----------|:----------------------:|
| **POSPage** | `pages/POSPage.tsx` | Orchestrator: ambil data + rangkai semua | — (lewat anaknya) |
| **MenuGrid** | `components/MenuGrid.tsx` | Tampilkan kotak-kotak menu, kirim sinyal saat diklik | ❌ |
| **VariantPickerModal** | `components/VariantPickerModal.tsx` | Pilih varian/isi paket (mis. "Teh: Manis", "Kuah: Semur") | ❌ |
| **CartPanel** | `components/CartPanel.tsx` | Panel keranjang: tab, pilih meja, daftar, subtotal, tombol aksi | ❌ |
| ↳ **CartItemRow** | (di dalam `CartPanel.tsx`) | 1 kartu item di keranjang (sebelum disimpan) | ❌ |
| ↳ **ActiveOrdersView** | `components/ActiveOrdersView.tsx` | Daftar pesanan dine-in yang **sudah** disimpan | ✅ |
| ↳ **ActiveTakeawaysView** | `components/ActiveTakeawaysView.tsx` | Daftar pesanan takeaway yang **sudah** disimpan | ✅ |
| **PaymentModal** | `components/PaymentModal.tsx` | Proses bayar (tunai/QRIS/transfer, kembalian, struk) | ✅ |
| **ShiftGate / OverdueShiftGate / OpenShiftDialog** | `pages/POSPage.tsx` + `components/` | "Penjaga pintu": kalau belum buka kasir, layar input dikunci | ✅ |

> **Kunci memahami CartPanel:** dia punya **2 wajah**.
> - Saat kamu sedang **mengetik pesanan baru** → menampilkan `CartItemRow` (keranjang, masih di browser).
> - Saat pesanan **sudah disimpan** → menampilkan `ActiveOrdersView` (terhubung server).
>
> Itu sebabnya tombol `− + 🗑️` yang mirip muncul di dua tempat — yang satu lokal, yang satu nyambung server.

---

## 2. Data Layer — "datanya dari mana?"

Ada **3 tempat** data bisa berada. Memahami ini = memahami separuh aplikasi:

```
  (1) MEMORI BROWSER            (2) SERVER / BACKEND          (3) DATABASE
      = cartStore                   = endpoint + service          = MySQL
  ┌──────────────────┐          ┌──────────────────────┐     ┌──────────────┐
  │ Keranjang sebelum │  Simpan  │ transactions.service │     │ tabel:       │
  │ disimpan.         │ ───────► │ (logika + hitung     │ ──► │ transaction  │
  │ Hilang kalau      │   Bayar  │  stok, total, dll)   │     │ transaction_ │
  │ ditutup*.         │          │                      │     │   item       │
  └──────────────────┘          └──────────────────────┘     │ transaction_ │
   *sebenarnya disimpan                                       │   payment    │
    sementara di localStorage                                 └──────────────┘
```

- **Selama menyusun pesanan** → semua di **memori browser** (`cartStore`). Server belum tahu apa-apa.
- **Begitu tekan Simpan/Bayar** → dikirim ke **server**, server menghitung & menyimpan ke **database**.

Analoginya keranjang belanja online: nambah-kurangin barang itu urusan HP-mu sendiri;
toko baru tahu saat kamu **checkout**.

---

## 3. Alur lengkap, langkah demi langkah

### Langkah 0 — Penjaga pintu: harus ada shift kasir

Sebelum bisa input apa pun, `POSPage` cek: **ada tepat 1 shift kasir aktif?**

- 0 shift → tampil "Belum ada shift kasir aktif" (kasir bisa tekan **Buka Kasir**).
- 2+ shift → tampil "Ada N shift aktif" (harus tutup salah satu dulu).
- 1 shift tapi kedaluwarsa → tampil `OverdueShiftGate` (arahkan ke Tutup Kasir).
- 1 shift sehat → ✅ layar input muncul.

Data shift diambil dari `shiftService.getActiveShifts()` dan **otomatis dicek ulang
tiap 25 detik** (*real-time* ringan).

### Langkah 1 — Pilih menu

Kamu klik satu kotak di **MenuGrid**. MenuGrid tidak memutuskan apa-apa, dia cuma
lapor ke POSPage: *"menu ini diklik"* (lewat `onMenuClick`). Lalu `handleMenuClick`
di POSPage memutuskan:

```
Menu diklik
   │
   ├─ Menu biasa (mis. Nasi Putih) ──► langsung masuk keranjang
   │
   └─ Menu varian/paket (mis. Paket C, Teh) ──► buka VariantPickerModal dulu
            │
            └─ pilih "Kuah: Semur", "Minuman: Teh Manis" ──► baru masuk keranjang
```

Masuk keranjang = memanggil `cart.addItem(...)`. **Semua masih di browser.** Belum ada server.

### Langkah 2 — Keranjang (masih di browser)

Pesanan muncul di **CartPanel** sebagai kartu-kartu **CartItemRow**. Di sini kamu bisa:

| Aksi | Tombol | Yang terjadi |
|------|--------|--------------|
| Tambah jumlah | `+` | Angka di browser naik (`updateQty`) |
| Kurangi jumlah | `−` | Angka di browser turun |
| Hapus item | 🗑️ | Item dibuang dari daftar browser (`removeItem`) |
| Tambah catatan | ✏️ | Catatan disimpan di browser (`updateNotes`) |

Semua menyentuh `cartStore` saja → **tidak ada panggilan server sama sekali.**

### Langkah 3 — Simpan: keranjang berubah jadi transaksi nyata

Kamu pilih meja, lalu tekan **Simpan** (atau **Bayar** = simpan + langsung bayar).
Di sinilah pertama kali server dihubungi:

```
Tekan "Simpan"
   │ POSPage: handleSubmit()  → kemas isi keranjang jadi 1 paket data
   ▼
transactionService.create(payload)          ← file frontend/src/services/transactionService.ts
   │ kirim ke alamat:
   ▼
POST /transactions                           ← endpoint backend
   │
   ▼
transactions.routes.ts  →  handleCreate (controller)  →  transactions.service.ts
   │                                                         (hitung total, kurangi stok,
   │                                                          tempel ke shift aktif)
   ▼
Database: baris baru di tabel  transaction + transaction_item
```

Setelah sukses: keranjang dikosongkan, dan CartPanel **ganti wajah** jadi
`ActiveOrdersView` (menampilkan pesanan yang barusan tersimpan).

### Langkah 4 — Edit pesanan yang SUDAH disimpan

Beda dengan Langkah 2! Sekarang pesanan sudah di database, jadi tiap perubahan
**langsung dikirim ke server** (lewat `ActiveOrdersView`):

| Aksi | Endpoint backend | Catatan |
|------|------------------|---------|
| Ubah jumlah / catatan | `PATCH /transactions/:id/items/:itemId` | Stok ikut disesuaikan otomatis |
| Hapus item | `DELETE /transactions/:id/items/:itemId` | Stok dikembalikan + audit log |
| Ubah varian/paket | `PATCH /transactions/:id/items/:itemId/variant` | Tukar varian tanpa hapus-ulang |
| Tambah pesanan lagi | `POST /transactions/:id/items` | Ronde tambahan ke meja yang sama |

Setiap selesai, daftar **otomatis di-refresh** supaya angka di layar selalu sesuai server.

### Langkah 5 — Bayar

Tekan **Bayar** → POSPage menyiapkan transaksi mana yang dibayar, lalu membuka
**PaymentModal**. Mulai sini PaymentModal yang pegang kendali:

```
Tekan "Bayar"
   │ POSPage: handlePayTable() / handlePayOrder()  → tentukan transaksi target
   ▼
PaymentModal terbuka
   │ pilih metode (tunai/QRIS/transfer), masukkan uang, lihat kembalian + rincian
   ▼
transactionService.addPayment(id, payload)
   ▼
POST /transactions/:id/payments              ← HANYA owner + kasir (waiter tidak boleh)
   │
   ▼
transactions.service.ts  → catat pembayaran, kalau lunas → status jadi "paid"
   ▼
Database: baris baru di tabel  transaction_payment  + transaction.status = paid
```

Kalau pembayaran dipecah (mis. sebagian tunai sebagian QRIS = *split tender*),
`addPayment` dipanggil beberapa kali sampai lunas. Setelah lunas, struk bisa dicetak
dan meja kembali kosong.

---

## 4. Daftar endpoint backend yang dipakai `/pos`

Semua ada di `backend/src/modules/transactions/transactions.routes.ts`.
Urutan jalannya selalu: **route → controller → service → database.**

| Kapan dipakai | Endpoint | Siapa yang boleh |
|---------------|----------|------------------|
| Lihat pesanan 1 meja | `GET /transactions/table/:tableNumber` | semua login |
| Simpan pesanan baru | `POST /transactions` | semua login (termasuk waiter) |
| Tambah item ke pesanan | `POST /transactions/:id/items` | semua login |
| Ubah jumlah/catatan item | `PATCH /transactions/:id/items/:itemId` | semua login |
| Hapus item | `DELETE /transactions/:id/items/:itemId` | semua login |
| Ubah varian/paket item | `PATCH /transactions/:id/items/:itemId/variant` | semua login |
| **Bayar** | `POST /transactions/:id/payments` | **owner + kasir** |
| Batalkan slice bayar | `DELETE /transactions/:id/payments/:paymentId` | owner + kasir |
| Gabung meja / batal gabung | `POST /transactions/merge`, `/:id/unmerge` | owner + kasir |

> **Inilah kenapa tombol "Bayar" tidak muncul untuk waiter:** dilarang di 2 lapis —
> di tampilan (tombol disembunyikan) **dan** di server (`requireRole` menolak waiter).

---

## 5. Dari mana gambar-gambar menu di `/pos`?

Tiap kotak menu di **MenuGrid** menampilkan foto lewat satu baris: `<img src={menu.imageUrl}>`.
Kalau `imageUrl` kosong → muncul ikon garpu-pisau (`UtensilsCrossed`) sebagai cadangan.
Tapi foto itu sendiri tidak disimpan di dalam kode — ada 3 lapis asal-usulnya:

```
LAPIS 1 — nilai alamatnya:   kolom  imageUrl  di tabel menu (database)
                             contoh isi:  "/menu/paket-c.webp"
LAPIS 2 — file fisiknya:     folder  frontend/public/menu/paket-c.webp   ← (bukan folder backend!)
LAPIS 3 — cara masuk ke situ: di-upload owner di halaman Menu (bukan dari /pos)
```

**Saat upload (sekali, oleh owner di halaman Menu):**

```
Owner pilih/seret foto  (component MenuImageUpload)
  → menuService.uploadImage(file)
  → POST /api/menus/upload
  → backend (menus.upload.ts): foto diperkecil maks 800px + diubah ke WebP (library "sharp")
  → file disimpan ke  frontend/public/menu/<nama>-<waktu>.webp
  → server balikin teks  "/menu/<nama>-<waktu>.webp"
  → teks itu disimpan ke kolom imageUrl saat menu disimpan
```

**Saat tampil (tiap `/pos` dibuka):**

```
ambil daftar menu (GET /api/menus)  →  dapat imageUrl = "/menu/paket-c.webp"
  →  MenuGrid render <img src="/menu/paket-c.webp">
  →  browser ambil file dari  frontend/public/menu/
  →  foto muncul   (kalau imageUrl null → ikon garpu-pisau)
```

> **Catatan penting (sering bikin bingung):** file gambar disimpan di **folder frontend**
> (`frontend/public/menu/`), bukan di folder backend. Ini sengaja, supaya ikut disajikan
> bareng aset frontend lain. Kalau mau lihat/ganti file mentahnya, ke folder itu.
>
> Dua pola nama di folder itu: yang rapi (`paket-c.webp`) = bawaan/seed lama; yang berangka
> (`kerupuk-1780334796618.webp`) = hasil upload owner (`<slug>-<timestamp>.webp`).

---

## 6. Ringkasan "kalau ada yang nanya"

| Pertanyaan | Jawaban singkat |
|------------|-----------------|
| Otak halaman /pos? | `pages/POSPage.tsx` |
| Kotak-kotak menu? | `components/MenuGrid.tsx` |
| Kartu item di keranjang (`− + 🗑️`)? | `CartItemRow`, di bagian bawah `components/CartPanel.tsx` |
| Pesanan yang sudah masuk? | `components/ActiveOrdersView.tsx` (dine-in) / `ActiveTakeawaysView.tsx` (takeaway) |
| Pilih varian/paket? | `components/VariantPickerModal.tsx` |
| Proses bayar? | `components/PaymentModal.tsx` |
| Gambar menu tampil dari mana? | `<img src={menu.imageUrl}>` di `components/MenuGrid.tsx` |
| File gambar fisiknya di mana? | folder `frontend/public/menu/` |
| Upload foto menu? | `components/menu/MenuImageUpload.tsx` → backend `modules/menus/menus.upload.ts` |
| Isi keranjang disimpan di mana sebelum disimpan? | Memori browser: `stores/cartStore.ts` |
| File yang nelpon server? | `services/transactionService.ts` |
| Logika + database di server? | `backend/src/modules/transactions/transactions.service.ts` |

---

### Aturan praktis mencari kode (biar nggak nyasar lagi)

Jangan cari pakai kata umum berbahasa Indonesia ("tambah", "bayar") — itu muncul
ratusan kali. Cari pakai **hal yang paling unik**:

- Cari nama ikon: `Trash2`, `Minus`, `Plus` → langsung ketemu tombolnya.
- Cari label spesifik: `label="Hapus item"` → biasanya cuma 1 hasil.
- Cari nama endpoint: `/payments` → ketemu semua kode yang berhubungan dengan bayar.
