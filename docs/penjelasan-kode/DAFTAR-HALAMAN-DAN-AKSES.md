# 📖 Daftar Halaman, Fitur, & Siapa yang Boleh Akses

> Penjelasan semua halaman aplikasi dengan bahasa sehari-hari (bukan bahasa programmer). Dibuat 2026-06-16. Sumber kebenaran akses: [App.tsx](../../frontend/src/App.tsx) + menu navigasi [Layout.tsx](../../frontend/src/components/Layout.tsx).

## Tiga jenis pengguna (role)

| Role | Intinya |
|---|---|
| **Owner** (pemilik) | Bisa akses SEMUA halaman. Satu-satunya yang bisa atur menu, harga, pengguna, laporan, dan pengaturan. |
| **Kasir** | Jualan + **pembayaran** + tutup kasir. Tidak bisa atur menu/harga/pengguna. |
| **Pelayan** | Fokus **mencatat pesanan** + cek meja + cek stok. **Tidak bisa menerima pembayaran.** |

Aturan emas: **mencatat pesanan boleh kasir & pelayan (setara)**, tapi **menerima uang / tutup kasir hanya kasir & owner**.

---

## Tabel akses cepat (halaman × role)

| Menu (nama di aplikasi) | Halaman | Owner | Kasir | Pelayan |
|---|---|:---:|:---:|:---:|
| (sebelum masuk) | Login | ✅ | ✅ | ✅ |
| Beranda | Dashboard | ✅ | ✅ | ✅ |
| Transaksi | POS / kasir jualan | ✅ | ✅ | ✅ |
| Meja | Status Meja | ✅ | ✅ | ✅ |
| Riwayat | Riwayat Transaksi | ✅ | ✅ | ❌ |
| Tutup Kasir | Settlement | ✅ | ✅ | ❌ |
| Stok | Stok Porsi | ✅ | ✅ | ✅ |
| Laporan | Laporan Bisnis | ✅ | ❌ | ❌ |
| Menu | Katalog Menu | ✅ | ❌ | ❌ |
| Pengguna | Manajemen Pengguna | ✅ | ❌ | ❌ |
| Tagihan | Tagihan Operasional | ✅ | ❌ | ❌ |
| Pengaturan | Setelan Sistem | ✅ | ❌ | ❌ |

> Catatan: walau Owner & Pelayan sama-sama bisa membuka **Transaksi (POS)**, tombol **Bayar** hanya muncul untuk Owner & Kasir. Pelayan hanya bisa menyimpan pesanan.

---

## Penjelasan tiap halaman

### 🔑 Login
**Untuk apa:** pintu masuk aplikasi. Pegawai pilih namanya lalu masukkan PIN 6 angka.
**Fitur:** tombol angka besar (ramah HP), aplikasi mengingat nama terakhir (tinggal masukkan PIN), tampil nama & jam buka restoran.
**Akses:** semua orang (sebelum login).

---

### 🏠 Beranda
**Untuk apa:** halaman pertama setelah login. **Tampilannya berbeda tergantung siapa yang login.**

- **Beranda Owner:** ringkasan bisnis hari ini sekilas — penjualan, menu terlaris, grafik tren, dan setoran kasir terbaru. Tiap bagian ada tombol "Lihat Semua →" menuju Laporan.
- **Beranda Kasir:** status kasir (sudah buka/belum), ringkasan penjualan hari ini per cara bayar, pengingat stok menipis. Kalau belum buka kasir, ada tombol besar "Buka Kasir".
- **Beranda Pelayan:** tombol besar "Input Order", info stok porsi hari ini, dan info kasir yang sedang bertugas.

**Akses:** semua role (masing-masing lihat versinya sendiri).

---

### 🧾 Transaksi (POS)
**Untuk apa:** tempat utama mencatat pesanan dan (untuk kasir) menerima pembayaran.
**Fitur:**
- Daftar menu (cari + per kategori); klik menu untuk masuk keranjang.
- Menu varian/paket membuka jendela pilihan (mis. Dada/Paha, Goreng/Bakar).
- Keranjang: ubah jumlah, ubah varian, hapus, tambah catatan ke dapur.
- Simpan pesanan, atau langsung Bayar.
- Bisa lihat pesanan meja yang masih berjalan + pesanan bungkus yang belum dibayar.

**Beda per role:** tombol **Bayar hanya untuk Owner & Kasir**. Pelayan hanya bisa **Simpan Pesanan**.
**Akses:** Owner, Kasir, Pelayan.

---

### 🪑 Meja (Status Meja)
**Untuk apa:** melihat kondisi 9 meja sekaligus dan masuk ke pesanan tiap meja.
**Fitur:**
- Kotak warna tiap meja: hijau = kosong, kuning = terisi, merah = sudah dibayar sebagian.
- Klik meja → masuk ke Transaksi (POS) meja itu.
- Menu titik-tiga (⋮) di meja terisi: "Buka POS" + "Gabung ke meja lain".

**Beda per role:** tombol **Gabung Meja hanya untuk Owner & Kasir**.
**Akses:** Owner, Kasir, Pelayan.

---

### 📋 Riwayat (Riwayat Transaksi)
**Untuk apa:** daftar semua transaksi dengan penyaring, untuk dicek atau dibereskan.
**Fitur:**
- Saring berdasarkan tanggal (Hari Ini / 1 Minggu / 1 Bulan / dst), status (terbuka/lunas/batal), dan jenis (makan di tempat/bungkus).
- Klik baris untuk lihat rincian (item, diskon, pajak, pembayaran, info gabungan meja).
- Membayar transaksi yang masih terbuka langsung dari sini.
- Membatalkan transaksi (void).

**Beda per role:** membatalkan transaksi yang **sudah lunas hanya Owner**.
**Akses:** Owner, Kasir.

---

### 🧮 Tutup Kasir (Settlement)
**Untuk apa:** menutup sesi kerja kasir di akhir shift dan mencocokkan uang fisik dengan catatan sistem.
**Fitur:**
- Tutup shift dulu, lalu hitung uang fisik per cara bayar (tunai, kartu, QRIS, dll).
- Sistem menampilkan selisih (lebih/kurang) otomatis.
- Rincian per bank untuk metode yang pakai bank.

**Beda per role:** Kasir yang **mengisi & mengirim** setoran; Owner bisa **menandai "sudah direview"**.
**Akses:** Owner, Kasir.

---

### 📦 Stok (Stok Porsi)
**Untuk apa:** mengelola stok bahan/porsi harian (mis. ayam, teh) supaya tidak kejual padahal habis.
**Fitur:**
- Daftar item stok + status aman/menipis/habis.
- Restock pagi (isi banyak sekaligus), barang masuk (tambahan di tengah hari), opname (cocokkan dengan hitungan fisik), tandai habis.
- Riwayat perubahan stok tiap item.

**Akses:** Owner, Kasir, Pelayan (semua bisa bantu kelola stok harian).

---

### 📊 Laporan (Laporan Bisnis)
**Untuk apa:** analisis bisnis lengkap untuk pemilik.
**Fitur (4 tab):**
- **Ringkasan:** angka-angka penting (omzet, rata-rata tagihan, laba).
- **Menu:** menu paling laris vs yang kurang laku.
- **Tren:** grafik omzet dari hari ke hari.
- **Kasir:** performa & setoran tiap kasir.
- Bisa pilih periode (minggu ini / bulan ini / rentang sendiri).

**Akses:** Owner saja.

---

### 🍱 Menu (Katalog Menu)
**Untuk apa:** mengatur daftar menu yang dijual.
**Fitur:**
- Tab "Menu Jual" (yang tampil ke kasir/pelayan) + tab "Varian/SKU" (bahan internal, tidak tampil di POS).
- Tambah/ubah/nonaktifkan menu, atur harga, varian (mis. Paha/Dada), modal (cost), foto.
- Hubungkan menu ke stok + atur paket (pilihan lauk + tambahan harga).

**Akses:** Owner saja.

---

### 👥 Pengguna (Manajemen Pengguna)
**Untuk apa:** mengelola akun pegawai.
**Fitur:**
- Daftar owner + staf (kasir & pelayan).
- Tambah pegawai, ubah nama/PIN/role, nonaktifkan akun.
- Pengaman: tidak bisa menonaktifkan / ubah peran akun sendiri.

**Akses:** Owner saja.

---

### 🧾 Tagihan (Tagihan Operasional)
**Untuk apa:** mencatat pengeluaran rutin bulanan (listrik, air, sewa, kebersihan, dll).
**Fitur:** pilih bulan, daftar tagihan + totalnya, tambah/ubah/hapus tagihan.
**Akses:** Owner saja.

---

### ⚙️ Pengaturan (Setelan Sistem)
**Untuk apa:** mengatur "mesin" di balik aplikasi — biasanya disetel sekali di awal lalu jarang diubah.
**Fitur (beberapa tab):**
- **Metode pembayaran:** tunai, kartu, QRIS, dll (aktif/nonaktif + warna).
- **Bank:** daftar bank untuk pencocokan setoran.
- **Pajak:** setelan PB1 (pajak restoran).
- **Jam shift:** jam shift pagi & malam.
- **Identitas:** nama, logo, alamat, jam buka, telepon restoran (tampil di struk).

**Akses:** Owner saja.

---

## Ringkasan singkat (1 kalimat per role)
- **Pelayan** = mencatat pesanan + cek meja + cek stok.
- **Kasir** = semua yang pelayan bisa **+ menerima pembayaran + tutup kasir + riwayat**.
- **Owner** = semua yang kasir bisa **+ laporan + menu + pengguna + tagihan + pengaturan**.

> Halaman-halaman di atas saling terhubung: alur sehari-hari biasanya **Beranda → Transaksi (catat/bayar) → Meja → Tutup Kasir**, sementara Owner sesekali mengecek **Laporan** dan mengatur **Menu/Pengguna/Pengaturan**.
