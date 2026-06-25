# 🧪 Checklist Uji Manual — Pembayaran / Merge / Split

> Dibuat 2026-06-14. Kamu yang input sendiri di browser; ikuti langkahnya, lalu
> bandingkan dengan kolom **Diharapkan**. Centang **Lolos / Gagal** + catat kalau beda.
>
> Tujuan: subsistem pembayaran (Bayar Penuh / Bayar Sebagian / Gabung meja) belum
> pernah dites menyeluruh. Beberapa case sengaja dirancang untuk **menangkap bug
> "Tunai 0"** yang kamu temukan + memastikan fix-fix sesi ini (cap uang diterima,
> gratis-total) jalan.

***

## 0. Persiapan (sekali di awal)

* [x] Login sebagai **Kasir** (atau Owner) — bukan Waiter (waiter tak bisa bayar).
* [x] Pastikan ada **shift kasir terbuka** (kalau belum, buka shift dulu).
* [x] Pastikan ada beberapa menu dengan stok cukup (mis. Sayur Asem 15k, Ati Ayam 5k,
  Paket C 40k, Air Mineral 5k). Angka di bawah bisa kamu sesuaikan — yang penting
  **logika hasilnya** sama.
* [x] Catatan: PB1 dianggap **OFF** (tidak dibebankan ke pelanggan) di skenario ini.
  Kalau PB1 ON, "Total" akan beda — sesuaikan ekspektasimu.

Cara isi tiap case: **Langkah** = yang kamu lakukan · **Diharapkan** = yang harus muncul ·
lalu centang hasilnya.

***

## A. Bayar Penuh (single)

### A1 — Bayar penuh non-tunai (Transfer/QRIS)

* **Langkah:** Buat 1 pesanan dine-in (mis. total **100.000**). Buka **Bayar** → mode
  **Bayar Penuh** → pilih **Transfer Bank** → pilih bank → **Lanjut** → **Konfirmasi & Bayar**.
* **Diharapkan:** Layar "Pembayaran Berhasil", **Total dibayar Rp 100.000**. Struk: baris
  metode **"Transfer Bank (…) 100.000"**. TIDAK ada baris "Tunai".
* [x] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### A2 — Bayar penuh TUNAI + kembalian  ⭐ (fokus bug "Tunai 0")

* **Langkah:** Pesanan total **100.000**. Bayar → **Tunai** → **Uang Diterima = 150.000**
  → Lanjut → Konfirmasi & Bayar.
* **Diharapkan:** Kembalian **Rp 50.000** tampil. Struk: **"Tunai 150.000"** lalu
  **"Kembali 50.000"**.
  ⚠️ **Kalau struk menampilkan "Tunai 0" → ini bug yang kita cari, tandai GAGAL + screenshot.**
* [x] Lolos
* [x] Gagal
* catatan: gagal, karena kalau tagihan 100k, di input 150k ditolak, (pembulatan besar 100k = max pembayaran 100k)

### A3 — Bayar penuh TUNAI uang pas

* **Langkah:** Pesanan total **100.000**. Bayar → Tunai → tombol **"Uang pas"** (atau ketik
  100.000) → Lanjut → Konfirmasi & Bayar.
* **Diharapkan:** Tidak ada kembalian. Struk: **"Tunai 100.000"**, tanpa baris "Kembali".
* [x] Lolos
* [ ] Gagal
* catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### A4 — Cap "Uang Diterima" (fix sesi ini)

* **Langkah:** Pesanan total **145.000**. Bayar → Tunai → ketik angka kebesaran (mis.
  **20000000000** / banyak nol).
* **Diharapkan:** Muncul error merah **"Maksimal Rp 200.000"**, kotak kembalian **hilang**,
  tombol **Lanjut MATI**. Lalu ganti ke **200.000** → error hilang, **kembalian 55.000**,
  Lanjut nyala.
* [x] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### A5 — Kurang bayar (tunai < tagihan)

* **Langkah:** Pesanan total **100.000**. Bayar → Tunai → Uang Diterima **80.000**.
* **Diharapkan:** Error **"Kurang dari tagihan (Rp 100.000)"**, tombol Lanjut **MATI**.
* [x] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

***

## B. Diskon

### B1 — Diskon sebagian

* **Langkah:** Pesanan total **100.000**. Bayar Penuh → **Diskon 20.000**.
* **Diharapkan:** Rincian: Subtotal 100.000, Diskon −20.000, **Total Bayar 80.000**.
  Bayar tunai uang pas 80.000 → sukses, struk **TOTAL 80.000** + baris **Diskon −20.000**.
* [x] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### B2 — Diskon penuh (gratis-total)  ⭐ (fix sesi ini)

* **Langkah:** Pesanan total **160.000**. Bayar → ketik **Diskon 160.000**.
* **Diharapkan:** **Total Bayar Rp 0**. Toggle **"Bayar Sebagian" HILANG** (otomatis Bayar
  Penuh). Tombol Lanjut **bisa** dipencet (tidak mentok).
* [ ] Lolos
* [x] Gagal
* catatan: tidak bisa, diskon walau ssudah kamu benerin bayar sebagian, kalau di submit tetap di tolak karena backend menolak jumlah tagihan = 0.

### B3 — Diskon melebihi subtotal

* **Langkah:** Pesanan total **100.000**. Bayar → Diskon **120.000**.
* **Diharapkan:** Error **"Diskon tidak boleh melebihi subtotal"**, tombol Lanjut **MATI**.
* [x] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

***

## C. Bayar Sebagian (split)

### C1 — Split 2 metode sampai lunas

* **Langkah:** Pesanan total **85.000**. Bayar → **Bayar Sebagian**. Slice-1: **Transfer
  40.000** → Lanjut → Konfirmasi. Lalu slice-2: pilih **Tunai**, nominal otomatis **45.000**
  (sisa), Uang Diterima 50.000 → Lanjut → Konfirmasi.
* **Diharapkan:** Setelah slice-2 → **lunas**. Panel: Total 85.000 / Sudah Bayar 85.000 /
  Sisa 0. Struk: baris **Transfer 40.000** + **Tunai 50.000** + **Kembali 5.000**.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### C2 — Pilih metode untuk slice ke-2

* **Langkah:** Lanjutan C1 setelah slice-1. Di langkah **INPUT** (sebelum Lanjut), perhatikan
  apakah grid **Metode Pembayaran** muncul untuk slice-2.
* **Diharapkan:** Bisa pilih metode berbeda untuk slice-2 (mis. slice-1 Transfer, slice-2 Tunai).
  Catatan: pilih metode/nominal di langkah INPUT; layar REVIEW (setelah Lanjut) read-only —
  tekan **← Ubah** kalau mau ganti.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### C3 — Nominal slice melebihi sisa

* **Langkah:** Pesanan total **85.000**, slice-1 sudah 40.000 (sisa 45.000). Slice-2: ketik
  nominal **60.000**.
* **Diharapkan:** Error **"Melebihi sisa…"**, tombol Lanjut **MATI**.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### C4 — Hapus slice (sebelum lunas)

* **Langkah:** Pesanan total **85.000**, slice-1 **40.000** sudah masuk (Riwayat pembayaran #1).
  Pencet ikon **🗑 (hapus)** di slice-1.
* **Diharapkan:** Slice hilang, **Sudah Bayar** balik ke 0, **Sisa** balik ke 85.000.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### C5 — Diskon terkunci setelah slice pertama

* **Langkah:** Split, slice-1 dengan **Diskon 10.000** sudah masuk. Lihat field Diskon saat
  mau input slice-2.
* **Diharapkan:** Field Diskon **terkunci** (tak bisa diubah), keterangan "Terkunci setelah
  pembayaran pertama".
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

***

## D. Gabung / Merge

### D1 — Gabung multi-pesanan 1 meja

* **Langkah:** Di **Meja 3**, buat **2 pesanan terpisah** (mis. Pesanan-1 = 50.000,
  Pesanan-2 = 35.000). Pencet **Bayar** (Bayar Semua). Di modal muncul picker
  **"Pilih pesanan untuk dibayar"** (2 tercentang). Bayar penuh.
* **Diharapkan:** **Total = 85.000** (agregat). Setelah bayar → struk **"Gabungan 2 pesanan"**,
  semua item kedua pesanan tampil, **TOTAL 85.000**. Kedua pesanan jadi lunas.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### D2 — Uncheck salah satu pesanan (bayar sebagian dari meja)

* **Langkah:** Sama seperti D1, tapi **uncheck Pesanan-2** sebelum bayar.
* **Diharapkan:** Total ikut turun jadi **50.000** (hanya Pesanan-1). Setelah bayar,
  Pesanan-2 **tetap terbuka** di meja itu.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### D3 — Gabung Meja Lain (inter-meja) + Unmerge

* **Langkah:** Di Meja 1 ada pesanan, Meja 2 ada pesanan. Buka Bayar di Meja 1 → tombol
  **"Gabung Meja Lain"** → pilih Meja 2. Lihat panel "Tagihan gabungan dari meja lain".
  Lalu pencet ikon **Unlink** untuk melepas Meja 2.
* **Diharapkan:** Saat digabung → Total = jumlah kedua meja. Setelah **Unlink** → Meja 2
  lepas (Total balik ke Meja 1 saja), Meja 2 muncul lagi sebagai pesanan terpisah.
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### D4 — Gabung + Split barengan

* **Langkah:** Gabung Meja 1 + Meja 2 (total mis. 85.000). Pilih **Bayar Sebagian**, bayar
  slice-1 (mis. 40.000), lalu slice-2 sisa (45.000).
* **Diharapkan:** Setelah lunas → struk gabungan 2 pesanan, total 85.000, 2 baris pembayaran.
  Panel Unlink **terkunci** begitu slice pertama masuk ("sudah ada pembayaran").
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

***

## E. Setelah refactor (regресi — pastikan tak ada yang rusak)

### E1 — Reopen pesanan yang sudah lunas (bug payment-race lama)

* **Langkah:** Bayar lunas 1 meja. Tanpa refresh, di sisi yang sama pencet **Bayar** lagi di
  pesanan yang sama (kalau masih kelihatan).
* **Diharapkan:** Tidak bisa bayar dobel; idealnya muncul layar "sudah dibayar" / pesanan
  hilang dari daftar. (Catatan: ini area bug lama yang belum digarap — kalau aneh, catat saja.)
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

### E2 — Cetak ulang struk dari Riwayat

* **Langkah:** Buka **Riwayat**, cari transaksi yang tadi dibayar tunai, cetak/lihat struknya.
* **Diharapkan:** Struk menampilkan **nominal pembayaran asli** (mis. Tunai 100.000), TANPA
  baris kembalian (perilaku cetak-ulang). Bandingkan dengan struk saat-bayar tadi.
  ⚠️ Kalau di sini "Tunai" menampilkan angka **benar** tapi di layar sukses tadi **0**, itu
  petunjuk kuat sumber bug "Tunai 0".
* [ ] Lolos / \[ ] Gagal — catatan: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_

***

## Ringkasan hasil

| Bagian         |   Lolos  | Gagal |
| -------------- | :------: | :---: |
| A. Bayar Penuh | \_\_ / 5 |       |
| B. Diskon      | \_\_ / 3 |       |
| C. Split       | \_\_ / 5 |       |
| D. Merge       | \_\_ / 4 |       |
| E. Regресi     | \_\_ / 2 |       |

**Case yang GAGAL (tulis nomor + apa yang terjadi):**

*
  ***
*
  ***

> Setelah selesai, kasih tahu aku case mana yang GAGAL + apa yang muncul (screenshot kalau
> bisa). Dari situ kita perbaiki satu-satu — terutama "Tunai 0" (A2 / E2) yang masih perlu
> reka-ulang untuk ketemu akar masalahnya.

