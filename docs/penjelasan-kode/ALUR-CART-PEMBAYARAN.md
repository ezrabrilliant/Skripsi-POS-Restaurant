# 🪑 Alur Meja → Cart → Pembayaran

> HARUS TEKNIS, YANG SEKARANG TIDAK TEKNIS SAMA SEKALI! SAYA BUTUH DETAIL DAN TEKNISNYA BUKAN HANYA PENJELASAN ALUR FLOW, SAYA PERLU SEPERTI ALUR-DATA-POS

***

## 1. Satu ide yang harus dipahami duluan

Di sistem ini **tidak ada "tabel meja"** yang menyimpan status meja.
Status meja (kosong / terisi / dibayar sebagian / digabung) **selalu dihitung ulang** dari daftar transaksi.

Bayangkan papan tulis kasir:

* Tiap **pesanan** = satu baris transaksi.
* Sistem melihat semua baris hari ini, lalu menyimpulkan sendiri:
  *"Oh, meja 5 masih ada pesanan belum dibayar → berarti meja 5 terisi."*

Jadi kalau kamu bingung "di mana status meja disimpan?" — jawabannya: **tidak disimpan, tapi disimpulkan.**

***

## 2. Tiga hal yang menentukan keadaan sebuah meja

Tiap transaksi punya 3 penanda penting:

| Penanda        | Artinya                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------- |
| `tableNumber`  | Meja berapa (kosong kalau *takeaway*)                                                         |
| `status`       | `open` (masih jalan) / `paid` (lunas) / `void` (dibatalkan)                                   |
| `payments`     | Daftar pembayaran. Kosong = belum dibayar sama sekali                                         |
| `mergedIntoId` | Penanda gabung. Kosong = berdiri sendiri. Berisi angka = "aku sudah digabung ke pesanan lain" |

Dari 4 penanda itu saja, semua keadaan meja bisa ditebak:

* **Meja kosong** → tidak ada pesanan `open` di meja itu.
* **Meja terisi** → ada pesanan `open` yang berdiri sendiri.
* **Dibayar sebagian** → pesanan masih `open` TAPI sudah ada minimal 1 pembayaran. (Ini yang bikin meja jadi **merah**.)
* **Sudah digabung** → semua pesanan meja itu sudah "pindah" ke meja lain (`mergedIntoId` terisi). Meja ini jadi read-only; bayarnya di meja tujuan.

***

## 3. `mergedIntoId` — penjelasan gabung meja

Ini bagian yang paling sering bikin bingung, jadi pakai cerita:

> Meja 3 dan Meja 5 mau bayar jadi satu.
> Sistem **tidak** memindahkan makanan atau menyalin data.
> Sistem cuma menempelkan **catatan tempel** di pesanan Meja 3: *"tagihanku ikut ke pesanan Meja 5."*
> Itulah `mergedIntoId` = id pesanan Meja 5.

Akibatnya:

* Pesanan Meja 3 **tidak hilang**, cuma "menunjuk" ke Meja 5.
* Saat menampilkan daftar meja, pesanan yang sudah menempel **disembunyikan** supaya tidak dihitung dua kali — yang tampil cuma meja tujuan (Meja 5).
* Total tagihan Meja 5 = pesanan Meja 5 **+** semua pesanan yang menempel padanya.

Penting: **gabung baru benar-benar terjadi saat menekan bayar**, bukan saat menyiapkan. Kalau kasir batal di tengah jalan, tidak ada yang tergabung → tidak ada meja "nyangkut".

***

## 4. Warna & ikon meja di picker (teknis)

Fungsi `deriveTableStatus` ([lib/tableStatus.ts:71](../../frontend/src/lib/tableStatus.ts#L71))
**daftar: meja nomor berapa saja yang masuk tiap keadaan** (terisi, dibayar-sebagian, dst). Warnanya diputuskan **belakangan** oleh
[CartPanel.tsx:247-321](../../frontend/src/components/CartPanel.tsx#L247).

Alurnya 3 langkah:

```
transaksi mentah
   │  deriveTableStatus()  -> daftar "meja nomor berapa yang keadaan X"
   ▼
{ terisi: [2,3,4,5,6,7,8,9], dibayar-sebagian: [6,7,9], tujuan-gabungan: [2,7], ... }
   │  CartPanel cek "meja ini ada di daftar mana?" (pakai .has)
   ▼
pilih kelas warna CSS  ->  kotak meja jadi kuning / merah / dst
```

Jadi warna lahir di `CartPanel` saat ia bertanya, untuk tiap kotak meja, *"nomor meja ini ada
di daftar dibayar-sebagian? di daftar tujuan-gabungan?"* — lalu memilih warna sesuai jawabannya.

### 4.1 Dua sumbu yang HARUS dipisah

Warna dan ikon menjawab **dua pertanyaan berbeda** — sering tertukar:

* **WARNA latar = soal uang.** Apakah meja sudah ada pembayaran? Kuning = belum,
  merah = sudah.
* **IKON = soal gabungan.** Apakah meja terlibat merge, dan dia jadi **sumber** atau
  **tujuan**? Rantai oranye = tujuan (penerima), rantai merah = sumber (dikosongkan).

Jadi **rantai oranye sendiri TIDAK berarti "punya pembayaran"** — artinya "meja ini punya
anak `mergedInto` (dia penerima gabungan)". Apakah dia juga punya pembayaran ditunjukkan oleh
**warna latar**, terpisah.

### 4.2 Empat daftar "meja nomor berapa saja yang …"

Tiap daftar isinya cuma nomor meja. Nama variabelnya di kode dalam kurung.

| Daftar (isinya nomor meja yang…)                  | Nama di kode               | Dibangun di                                          |
| ------------------------------------------------- | -------------------------- | ---------------------------------------------------- |
| **terisi** (punya pesanan berdiri sendiri)         | `occupiedTableNumbers`     | [L80-88](../../frontend/src/lib/tableStatus.ts#L80)  |
| **sudah ada pembayaran** (dibayar sebagian)        | `partialPaidTableNumbers`  | [L85-87](../../frontend/src/lib/tableStatus.ts#L85)  |
| **sudah dikosongkan** (semua pesanannya pindah ke meja lain) | `mergedAwayTableNumbers`   | [L92-103](../../frontend/src/lib/tableStatus.ts#L92) |
| **penerima gabungan** (menampung pesanan meja lain) | `mergedTargetTableNumbers` | [L110-122](../../frontend/src/lib/tableStatus.ts#L110) |

Patokan "dibayar sebagian" cuma satu — [tableStatus.ts:13](../../frontend/src/lib/tableStatus.ts#L13):

```TypeScript
export function isPartiallyPaid(transaction: Transaction): boolean {
  return transaction.status === 'open' && transaction.payments.length > 0
}
```

### 4.3 Urutan prioritas (yang pertama cocok, menang)

**Warna latar** — [CartPanel.tsx:276-285](../../frontend/src/components/CartPanel.tsx#L276):

```
selected (hijau) > partialPaid (MERAH) > occupied (KUNING) > mergedAway (MERAH) > kosong (abu)
```

> `partialPaid` sengaja dicek **sebelum** `occupied` supaya merah menang atas kuning.

**Ikon** — [CartPanel.tsx:288-318](../../frontend/src/components/CartPanel.tsx#L288):

```
✕ (selected) > rantai MERAH (mergedAway) > rantai ORANYE (mergedTarget) > kartu MERAH (partialPaid) > titik KUNING (occupied)
```

> Karena rantai oranye (`mergedTarget`) berprioritas di atas kartu (`partialPaid`), meja yang
> penerima-gabungan **sekaligus** dibayar-sebagian tampil **latar merah + rantai oranye**
> (bukan ikon kartu).

### 4.4 Tabel decode semua kombinasi

| Warna latar | Ikon          | Masuk daftar                 | Arti                                                            |
| ----------- | ------------- | ---------------------------- | -------------------------------------------------------------- |
| hijau       | ✕             | `selected`                   | Meja yang sedang dipilih kasir                                 |
| kuning      | titik         | `occupied`                   | Terisi, belum dibayar, tak ada merge                           |
| kuning      | rantai oranye | `occupied` + `mergedTarget`  | Penerima gabungan dari meja lain, **belum** ada pembayaran     |
| merah       | kartu         | `partialPaid`                | Sudah ada pembayaran (dibayar sebagian)                        |
| merah       | rantai oranye | `partialPaid` + `mergedTarget` | Sudah ada pembayaran **DAN** penerima gabungan                 |
| merah       | rantai merah  | `mergedAway`                 | Semua pesanannya pindah ke meja lain → read-only, bayar di tujuan |
| abu         | —             | (tak ada)                    | Kosong                                                         |

***

## 5. Alur lengkap: dari pilih meja sampai lunas

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Kasir pilih Meja 5                                         │
│    → sistem catat: "meja yang sedang dilihat = 5"            │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. Ambil semua pesanan OPEN milik Meja 5 (yang berdiri       │
│    sendiri). Pesanan yang sudah digabung ke meja lain         │
│    otomatis TIDAK ikut.                                       │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. Tampilkan pesanan + tandai keadaannya:                    │
│    - ada pembayaran? → tandai "dibayar sebagian" (merah)     │
│    - semua sudah digabung? → tandai "digabung" (read-only)   │
└─────────────────────────────────────────────────────────────┘
                          │
                  Kasir tekan "Bayar"
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. Siapkan target bayar (BELUM menggabung / membayar):       │
│    - pilih 1 pesanan jadi "induk" tagihan                    │
│    - kumpulkan pesanan lain sebagai "kandidat ikut digabung" │
│    - pesanan yang sudah dibayar-sebagian → "ikut dilunasi"   │
│    → buka layar Pembayaran                                    │
└─────────────────────────────────────────────────────────────┘
                          │
              Kasir konfirmasi pembayaran
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. Saat tekan bayar, server lakukan SEKALIGUS (atomik):      │
│    - tempelkan pesanan kandidat ke induk (mergedIntoId)       │
│    - catat pembayaran                                         │
│    - kalau sudah lunas → status jadi "paid" (induk + semua    │
│      pesanan yang menempel)                                   │
└─────────────────────────────────────────────────────────────┘
```

***

## 6. File-file yang terlibat (dan tugasnya)

| File                                                                                                | Tugas singkat                                                                                        |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [usePosData.ts](../../frontend/src/features/pos/usePosData.ts)                                      | **Otak halaman POS.** Ambil data, hitung status tiap meja, siapkan target bayar.                     |
| [transactionService.ts](../../frontend/src/services/transactionService.ts)                          | **Tukang pos.** Mengirim/mengambil data ke server (ambil pesanan meja, bayar, gabung, lepas gabung). |
| [CartPanel.tsx](../../frontend/src/components/CartPanel.tsx)                                        | **Tampilan keranjang & pesanan meja.** Cuma menampilkan; tidak menghitung sendiri.                   |
| [usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts)                                     | **Otak layar Pembayaran.** Hitung total gabungan, tangani bayar penuh / cicil / tunai-kembalian.     |
| [transactions.service.ts](../../backend/src/modules/transactions/transactions.service.ts) (backend) | **Penjaga aturan.** Memastikan gabung & bayar aman (mis. tidak boleh gabung yang sudah dibayar).     |

Aturan mainnya: **tampilan tidak menghitung apa pun sendiri.** Semua hitungan ada di "otak" (`usePosData` / `usePaymentFlow`), tampilan tinggal pakai. Ini pola "Controller" ala Laravel.

***

## 7. Istilah yang sering muncul di kode

* **`activeOrders`** = pesanan berdiri-sendiri milik meja yang sedang dilihat.
* **`occupied`** = meja yang sedang terisi.
* **`partialPaid`** = meja yang sudah dibayar sebagian (merah).
* **`mergedAway`** = meja yang semua pesanannya sudah digabung ke meja lain (read-only).
* **`mergedIn`** **/ kandidat** = pesanan meja LAIN yang menempel ke meja yang sedang dilihat.
* **`extraSettle`** = pesanan dibayar-sebagian yang ikut dilunasi sekalian saat "Bayar Semua".

> Daftar status meja di atas (occupied / partialPaid / mergedAway / dll) sekarang dihitung di satu tempat agar gampang dibaca — lihat `lib/tableStatus.ts`.

