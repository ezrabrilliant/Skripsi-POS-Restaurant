# Narasi Demo Sidang — Sistem POS Ayam Bakar Banjar Monosuko

> Gaya bercerita ke dosen penguji. Tiap bagian bisa langsung diucapkan sambil mendemokan layar.
> Disusun dari hasil pembacaan kode (backend Express + Prisma, frontend React) — bukan asumsi.

---

## 0. Gambaran Umum (pembuka)

"Jadi begini Pak, sistem yang saya bangun ini adalah POS berbasis web untuk restoran Ayam Bakar Banjar Monosuko. Karena restonya tidak punya komputer kasir maupun Wi-Fi sendiri, sistemnya saya rancang **mobile-first** dan **PWA** — jadi kasir dan waiter cukud pakai HP masing-masing, bisa di-*install* seperti aplikasi.

Ada **3 role**: *owner*, *cashier* (kasir), dan *waiter*. Pembagian wewenangnya tegas — yang memegang uang (pembayaran, buka/tutup kasir, setoran) hanya kasir dan owner, sedangkan input pesanan boleh dilakukan kasir maupun waiter, sama-sah."

---

## 1. Alur Login

"Yang pertama, login. Login-nya saya buat **sadar-perangkat** (*device-aware*) supaya cepat dipakai harian.

- **Pertama kali di sebuah HP**, muncul form 2 isian: **Nama** dan **PIN 6 digit**. Pegawai mengetik namanya sendiri — tidak ada daftar nama yang bisa dipilih, demi keamanan. Begitu PIN ke-6 ditekan, form otomatis ter-submit.
- **Login berikutnya di HP yang sama**, namanya sudah diingat (disimpan di *localStorage* perangkat). Jadi yang muncul cuma layar sapaan 'Halo, Jason' plus **numpad PIN saja** — tinggal ketik PIN, langsung masuk.
- Kalau HP-nya dipakai bergantian orang, ada tombol **'Ganti Pengguna'** yang menghapus nama tersimpan dan balik ke form awal.

Identitas pegawai dikenali dari **nama + PIN**, jadi PIN boleh sama antar pegawai — yang membedakan namanya. Server mencocokkan nama+PIN ke user yang masih aktif, lalu menerbitkan *token* JWT. Jadi tidak ada sesi yang disimpan di server, *stateless*."

*(Pendukung: `auth.service.ts` cocokkan name+pin+isActive; `LoginPage.tsx` dua mode fresh/cached; `authStore` simpan `pos-auth.lastUserName`.)*

---

## 2. Alur Shift (Buka Kasir)

"Nah ini bagian yang cukup saya banggakan, Pak — manajemen shift-nya.

**Setiap shift wajib diawali input modal awal (uang kas awal).** Jadi sebelum kasir bisa transaksi, dia harus 'Buka Kasir' dulu: pilih shift **Pagi** atau **Malam**, lalu isi nominal modal awal di laci.

Yang menarik, **jam shift itu bisa diatur sendiri oleh owner**. Di menu Setting ada tab **'Jam Shift'**, owner bisa set:
- *timezone* resto,
- jam mulai shift pagi,
- jam pergantian (*changeover*) pagi ke malam,
- jam berakhir shift malam.

Jadi kalau owner mau shift pagi mulai jam 7, pergantian jam 4 sore, malam berakhir jam 11 — tinggal diubah di situ, sistem ikut.

**Soal aturan buka shift-nya, justru saya buat longgar dan realistis** — karena di lapangan pergantian shift itu cair. Misalkan jam pergantian disetel jam 4 sore. Kasir shift malam mau login dan menjalankan shiftnya jam 4 sore padahal **shift pagi masih terbuka — itu boleh**, karena sistem ini berbasis **hari-bisnis** (*business day*), bukan mengunci satu shift pada satu waktu. Jadi shift pagi dan malam bisa tumpang-tindih sebentar saat transisi, itu normal.

Pembatasannya cuma ini:
1. **Tidak boleh buka shift pagi kalau sudah ada shift pagi** yang sama; dan kalau sudah lewat jam pergantian (lewat jam 4 sore), shift pagi tidak bisa dibuka lagi karena sudah masuk jendela malam.
2. **Tidak boleh buka shift malam kalau masih ada shift malam yang aktif.**

Di luar itu, **shift pagi praktis bebas buka-tutup** — tidak ada ritual setoran khusus. Yang **wajib setoran adalah shift malam**: saat tutup, otomatis masuk ke proses Tutup Kasir, yaitu **mencocokkan uang yang diterima kasir** (cash maupun transfer) **dengan uang yang sistem catat** — itu nanti saya jelaskan di bagian Settlement."

*(Pendukung: `AppSetting` simpan window; `shift-rules.ts canOpenShift()` — `single_active` + `out_of_window`; `shift-time.ts businessDateFor()`; guard `activeMarker` single-OPEN; tab `ShiftWindowTab.tsx`.)*

### 2b. Gerbang shift di layar POS

"Di sisi tampilan, halaman POS punya 'gerbang' pintar berdasarkan jumlah shift aktif:
- **0 shift aktif** → kalau yang buka kasir, muncul tombol 'Buka Kasir'; kalau waiter/owner, muncul info 'hubungi kasir'.
- **1 shift aktif** → langsung masuk POS, header menampilkan 'Shift Malam · Jason'.

Ada juga proteksi **shift kedaluwarsa** (*overdue*): kalau ada shift kemarin yang lupa ditutup dan sekarang sudah lewat jam mulai pagi, sistem memblokir POS dan menyuruh menuntaskan shift lama itu dulu lewat setoran."

---

## 3. Alur Transaksi / Input Pesanan

seperti ini hasil program saya pak, sistem POS membutuhkan user untuk input cash awal pada setiap shift, pagi dan malam, ketika shift aktif pagi nyala, jam pada shift dapat di atur menggunakan role owner, di pengaturan shift, jamnya juga dapat diubah" tergantung owner ingin set shift jam berapa, lalu di tengah" dari shift pagi ke malam, ketika pergantian shift, misal jam pergantian jam 4 sore, shift malam ingin login dan jalankan shiftnya di saat shift pagi masih terbuka, itu boleh, karena kita di sistem ...... . yang membuat membatasi shift pagi dibuka adalah jika sudah ada shift pagi, dan jika shift pagi lebih dari jam 4 sore, dan yang membatasi buka shift malam adalah jika ada shift malam yang masih aktif. pembatasan hanya seperti itu, pada shift pagi tidak ada batasan buka tutup shift, kecuali shift malam yang otomatis masuk ke tutup kasir yaitu mencocokan uang yang diterima oleh kasir dan transfer, dengan uang aslinya berapa. lalu selama shift berjalan, kasir tersebut dapat melakukan transaksi, caranya pilih menu, kalau sudah kalau di hp pilih tombol keranjang, kalau di desktop langsung, terus pilih nomor mejanya. lalu ada 2 opsi, simpan dan bayar, selama pelanggan masih duduk di meja tersebut, maka terhitung transaksinya masih open, dan 1 meja dapat menyimpan beberapa transaksi sekaligus, agar misal pelanggan request / tambah pesanan dapat dilayani. setelah di simpan, kasir dapat mengubah pesanan selama pesanan tersebut statusnya masih open, di meja tersebut. bisa tambah, edit, delete. 1 meja dapat menyimpan banyak pesanan. meja yang masih aktif pelanggannya akan di beri pembeda, warna kuning agar terlihat pesanan tersebut masih on going/aktif. lalu anggap 1 meja ini sudah pesan dan ingin membayar, customer datangi kasir, ingin bayar, kasir klik meja pelanggan, dan klik bayar, pilih metode, lalu muncul struk.

### 3b. Yang terjadi di belakang layar saat order disimpan

"Saat pesanan disubmit, sistem otomatis:
- **mengurangi stok porsi** menu terkait (auto-*decrement*), dan mencatat pergerakan stok ke buku besar (*ledger*) untuk jejak audit;
- **mencatat modal/COGS** tiap item sebagai *snapshot* (untuk hitung laba nanti);
- resolusi stok pintar: menu biasa, menu bervarian, maupun paket — masing-masing tahu SKU stok mana yang harus dipotong."

---

## 4. Alur Pembayaran

"Sekarang anggap satu meja sudah selesai makan dan mau bayar. Pelanggan datang ke kasir.

1. Kasir **klik meja pelanggan**, lalu klik **'Bayar'**.
2. Kalau di meja itu ada beberapa Pesanan (#1, #2, ...), sistem otomatis menawarkan **menggabungnya** jadi satu tagihan — kasir bisa centang mana yang mau dibayar sekarang, sisanya tetap open.
3. **Pilih metode pembayaran.** Tombol metodenya dinamis dari konfigurasi owner (cash, QRIS, EDC, transfer, GoFood, GrabFood, dll). Untuk metode yang butuh bank (EDC/transfer), muncul pilihan bank.
4. **PB1 10%** dihitung otomatis di tahap bayar ini (bukan saat input pesanan).
5. Kalau **cash**, ada isian **'Uang Diterima'** plus tombol pecahan cepat, dan sistem langsung menghitung **kembalian**.
6. Sebelum benar-benar tersimpan, ada **langkah Review** — ringkasan rincian tagihan ditampilkan dulu, baru tekan 'Konfirmasi & Bayar'.
7. Setelah sukses, **muncul struk** di layar, dan ada tombol 'Simpan Struk' untuk mengunduh PDF. Struk di layar dan struk PDF sumbernya sama persis.

Sistem juga mendukung **split/bayar bertahap** (sebagian cash, sebagian transfer) dan **gabung meja**. Saat pembayaran lunas, status semua transaksi yang digabung ikut jadi **paid** secara berantai, dan tagihannya tidak dihitung dobel.

Satu hal soal wewenang: **tombol 'Bayar' disembunyikan untuk waiter.** Waiter boleh input dan ubah pesanan, tapi pembayaran hanya kasir dan owner — pemisahan tugas penanganan uang."

*(Pendukung: `PaymentModal.tsx` metode dinamis + bank combobox + PB1 + cash kembalian + step review; `addPayment()` atomik `FOR UPDATE` + merge `mergeSourceIds` + cascade paid; `buildReceiptRows()` layar≡PDF; permission owner/cashier-only.)*

---

## 5. Alur Tutup Kasir / Settlement

"Di penghujung hari, kasir shift malam melakukan **Tutup Kasir / Setoran**. Konsepnya **rekonsiliasi satu hari-bisnis penuh** — satu setoran per hari.

Caranya: sistem menampilkan **berapa yang seharusnya ada menurut catatan** (per metode: cash, transfer per bank, QRIS, dll, dihitung dari semua transaksi lunas hari itu). Kasir lalu **menghitung fisik uang aslinya** dan memasukkan angka hitungannya — ini **blind count**, jadi cocokkan uang yang benar-benar di laci dengan yang sistem catat. Sistem menampilkan **selisih** (*variance*) per metode.

Aturannya:
- Yang boleh menyetor adalah **kasir penutup shift terakhir** hari itu, atau **owner**.
- Shift harus sudah ditutup dulu.
- Satu hari-bisnis hanya boleh punya **satu setoran** (dikunci unik per tanggal).
- Owner bisa menandai setoran sudah **direview**.

Ada pengaman tambahan (REV 2.15): begitu suatu hari sudah disetor, hari itu **disegel** — kalau ada yang coba buka shift lagi di tanggal yang sudah disetor, ditolak, supaya transaksi baru tidak bocor mengacaukan rekonsiliasi yang sudah final. Kalau memang perlu dibuka lagi, owner bisa menghapus setoran itu dulu (un-seal)."

*(Pendukung: `settlements.service.ts` preview/create/review + `@@unique([date])` + cek kasir penutup; `settlement_method_counts` dinamis; bank breakdown runtime; `SettlementPage.tsx` blind count + variance + kartu 'sudah disetor' + Hapus setoran.)*

---

## 6. Alur Katalog Menu + Modal/COGS (owner)

"Untuk mengelola menu, owner punya halaman **Katalog Menu**. Di sini owner:
- menambah/ubah menu, harga jual, foto, kategori;
- mengatur **modal/COGS per menu** — angka modal ini **rahasia, tidak ikut terkirim ke tampilan POS publik**, hanya owner yang lihat. Tiap perubahan modal dicatat ke *change-log* (siapa, kapan, dari berapa ke berapa);
- membuat **varian** (misalnya potongan Dada/Paha, atau ukuran), tiap varian punya harga sendiri dan menunjuk **SKU stok** mana yang dipotong saat terjual, serta sumber modalnya;
- membuat **paket** — gabungan item tetap plus 'slot pilihan' (pelanggan pilih salah satu), dan tiap pilihan bisa punya **tambahan harga** (*upcharge*).

Modal per menu inilah yang dipakai untuk menghitung **Laba Kotor = Pendapatan − COGS** di laporan owner."

*(Pendukung: `menus.service.ts upsertMenu` reconcile varian in-place + `MenuCostMovement` + `cost-history`; `stockTargetMenuId`/`costSourceMenuId`; cost owner-only via `includeCost`.)*

> Catatan ruang lingkup: bahan baku mentah/belanja/vendor **sudah dihapus** (REV 2.11). Inventori sekarang = **barang jadi (porsi) saja**; konversi bahan jadi porsi dilakukan manual di rumah owner, di luar lingkup sistem.

---

## 7. Alur Stok Porsi

"Stok yang dipantau sistem adalah **stok porsi barang jadi**, dan halaman Stok ini **terbuka untuk semua role** (owner, kasir, waiter). Operasinya:
- **Restock Pagi** — isi stok awal hari, dengan kelipatan 5;
- **Barang Masuk (darurat)** — tambah stok mendadak di tengah hari (mis. ada kiriman), nominal bebas;
- **Opname** — cocokkan hitungan fisik; hanya kalau ada selisih baru tercatat sebagai penyesuaian;
- **Mark Habis** — tombol cepat menandai stok nol.

Setiap pergerakan stok — baik dari penjualan otomatis maupun restock/opname manual — tercatat di **buku besar stok** lengkap dengan jumlah sebelum/sesudah, alasan, pelaku, dan waktunya. Jadi bisa ditelusuri. Stok juga dipotong otomatis tiap ada penjualan, dan sistem memberi peringatan kalau ada yang menipis."

*(Pendukung: `stocks/portion.service.ts` restock-morning kelipatan 5 / emergency-in / opname delta≠0 / mark-habis idempotent; `PortionMovement` qtyBefore/after + FK sumber; snapshot `openingQtyToday`.)*

---

## 8. Alur Konfigurasi Metode Pembayaran & Bank (owner)

"Supaya sistem tidak kaku, **metode pembayaran dan bank bisa diatur sendiri oleh owner** (tidak di-*hardcode*). Di menu Setting:
- Owner bisa menambah metode baru, kasih label, warna, ikon, atur apakah metode itu **butuh bank**, berlaku untuk *dine-in*/*takeaway*, dan urutan tampilnya;
- Owner mengelola daftar bank, lalu mengaitkannya ke metode (mis. EDC → BCA, Mandiri);
- Penghapusan pakai **non-aktif** (*soft delete*), bukan hapus permanen, supaya riwayat setoran lama tetap konsisten.

Metode yang aktif inilah yang nanti muncul sebagai tombol di layar Pembayaran."

*(Pendukung: `payment-methods` + `banks` modul owner-only CRUD; junction N:N `payment_method_banks`; `requiresBank`/`allowDineIn`/`allowTakeaway`/`displayOrder`/`isActive`; `PaymentMethodsPage` 2 tab.)*

---

## 9. Alur Tagihan Bulanan / Bills (owner)

"Selain modal bahan, ada **tagihan operasional bulanan** yang dikelola owner: listrik, air, kebersihan, parkir, sewa. Owner mencatatnya per bulan beserta nominal dan catatan.

Yang penting untuk laporan: **tagihan ini ditampilkan terpisah dan TIDAK dikurangkan langsung dari Laba Kotor.** Laba Kotor murni Pendapatan − COGS; tagihan ditunjukkan sebagai beban operasional di sebelahnya, jadi owner tetap melihat keduanya tanpa mencampuradukkan."

*(Pendukung: `bills` modul owner-only, 5 kategori, per bulan; di dashboard `billTotal` tampil terpisah, profit = revenue − cogs − pb1Borne.)*

---

## 10. Alur Dashboard & Laporan per Role

"Terakhir, tiap role punya beranda dan laporan sesuai kebutuhannya:

- **Owner** — beranda berisi ringkasan cepat 7 hari (badge labanya ditandai '≈ estimasi'), lalu ada halaman **Laporan** lengkap dengan filter periode (hari ini/bulan/tahun/kustom) dan tab: **Ringkasan** (pendapatan, COGS, laba, rincian per metode & per bank), **Menu** (menu terlaris + margin), **Tren** (grafik omzet + jam ramai), dan **Kasir** (kinerja per kasir + riwayat selisih setoran).
- **Kasir** — beranda menampilkan kondisi shift, ringkasan hari ini per metode, jumlah transaksi yang masih open, dan tombol aksi. **Kasir tidak melihat modal/laba** — itu data owner.
- **Waiter** — beranda berfokus ke tombol besar 'Input Order', plus pengingat stok porsi dan shift yang sedang berjalan."

*(Pendukung: `dashboard.service.ts` owner/cashier/waiter; `OwnerDashboard`/`LaporanPage` tab + deep-link `?tab=`; profit = revenue − cogs − pb1Borne, bills terpisah; kasir tanpa cost.)*

---

## 11. Penutup — Ringkasan Wewenang (kalau ditanya penguji)

| Aktivitas | Owner | Kasir | Waiter |
|---|:--:|:--:|:--:|
| Input & ubah pesanan (open) | ✓ | ✓ | ✓ |
| Pembayaran | ✓ | ✓ | ✕ |
| Buka/Tutup kasir | ✓ (paksa) | ✓ | ✕ |
| Setoran / Settlement | ✓ | ✓ (penutup) | ✕ |
| Review setoran | ✓ | ✕ | ✕ |
| Stok porsi (lihat/opname/restock) | ✓ | ✓ | ✓ |
| Kelola menu + modal/COGS | ✓ | ✕ | ✕ |
| Kelola metode bayar & bank | ✓ | ✕ | ✕ |
| Tagihan bulanan | ✓ | ✕ | ✕ |
| Laporan penuh (laba, modal) | ✓ | ✕ | ✕ |

"Jadi keseluruhan alurnya, Pak: **login → buka kasir (modal awal) → catat pesanan per meja (bisa banyak pesanan, bisa diubah selama open, meja aktif ditandai kuning) → bayar (gabung pesanan, pilih metode, PB1, kembalian, struk) → tutup kasir & setoran (cocokkan fisik vs sistem) → owner pantau lewat laporan**. Wewenang tiap peran dijaga ketat sesuai pemisahan tugas penanganan uang."
