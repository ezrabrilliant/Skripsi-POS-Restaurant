# 🗺️ Peta `usePosData` (otak halaman Kasir)

> File: [usePosData.ts](../../frontend/src/features/pos/usePosData.ts). Ini daftar isi semua bagiannya dalam 1 baris per hal. Buka kalau lagi bingung "ini fungsi buat apa ya?". Dibuat 2026-06-16.

## Gambaran 1 kalimat
`usePosData` itu **manajer di belakang layar halaman Kasir**: dia ambil data, simpan perubahan, dan siapkan semua yang dibutuhkan tampilan. Halaman (`PosPage`) tinggal pakai — tidak menghitung apa pun sendiri.

Isinya dibagi 7 bagian (di kode ada tulisan `BAGIAN 1` ... `BAGIAN 7`).

---

## BAGIAN 1 — Ingatan layar
Hal yang bisa berubah saat halaman dipakai. Berubah → tampilan ikut menyesuaikan.

| Nama | Artinya |
|---|---|
| `showMobileCart` | Keranjang sedang ditampilkan di layar HP? |
| `pickerMenu` | Menu yang lagi dibuka di jendela varian/paket (null = tidak ada) |
| `showOpenShiftDialog` | Jendela "Buka Shift" sedang terbuka? |
| `inputMode` | Sedang mengetik pesanan baru (true) atau cuma melihat (false)? |
| `paymentTransactionId` / `paymentTableNumber` / `paymentCandidates` | Data untuk jendela Pembayaran: pesanan mana, meja berapa, pesanan lain yang ikut digabung |
| `variantEdit` | Item yang lagi diganti variannya (null = tidak sedang edit) |

## BAGIAN 2 — Ambil data dari server
Otomatis menyegarkan diri (beberapa tiap beberapa detik).

| Nama | Isinya |
|---|---|
| `menus` | Daftar menu aktif + info stok, urut terlaris |
| `activeShifts` / `singleActiveShift` | Shift yang sedang aktif |
| `activeOrders` | Pesanan berjalan di meja yang dipilih (makan di tempat) |
| `openTakeaways` | Pesanan bungkus yang masih berjalan |
| `openDineInToday` | Semua pesanan makan-di-tempat hari ini (untuk menandai status meja) |

## BAGIAN 3 — Status tiap meja
Dihitung dari daftar pesanan (lewat [tableStatus.ts](../../frontend/src/lib/tableStatus.ts)).

| Nama | Artinya |
|---|---|
| `occupiedTableNumbers` | Meja yang terisi |
| `partialPaidTableNumbers` | Meja yang baru dibayar sebagian (merah) |
| `mergedAwayTableNumbers` | Meja yang semua pesanannya sudah digabung ke meja lain |
| `mergedAwayOrders` / `mergedTargetTableNumber` | Detail meja terpilih yang sudah digabung + meja tujuannya |
| `mergedInGroups` | Pesanan meja lain yang menempel ke meja terpilih |
| `isSelectedTablePartiallyPaid` | Meja terpilih sudah dibayar sebagian? (kalau ya → terkunci) |

## BAGIAN 4 — Mode tampilan
| Nama | Artinya |
|---|---|
| `isDineInViewMode` / `isTakeawayViewMode` | Sedang mode "lihat" (bukan mengetik)? |
| `isViewMode` | Gabungan dua di atas |

## BAGIAN 5 — Simpan perubahan ke server
| Nama | Tugas |
|---|---|
| `invalidateAfterOrderChange` | Minta data disegarkan setelah pesanan berubah |
| `createMutation` | Simpan pesanan baru |
| `deleteItemMutation` | Hapus 1 item pesanan |
| `updateItemMutation` | Ubah jumlah/catatan item |
| `changeVariantMutation` | Ganti varian/paket item |
| `unmergeTableMutation` | Lepas meja dari gabungan |
| `rejectIfMergedAway` / `rejectIfTablePartiallyPaid` | Penjaga: tolak aksi kalau meja terkunci |

## BAGIAN 6 — Apa yang terjadi saat tombol diklik
Tiap `handle...` dipanggil dari 1 tombol. Pola: cek → ubah ingatan layar ATAU kirim ke server.

| Fungsi | Tombol / aksi |
|---|---|
| `handleMenuClick` | Klik kartu menu |
| `handlePickerConfirm` | Konfirmasi pilihan varian/paket |
| `handleSubmit` | "Simpan" pesanan |
| `handleSubmitAndPay` | "Simpan & Bayar" |
| `handleAddPesanan` | "Tambah Pesanan" |
| `handleCancelInput` | "Batal" |
| `handlePayTable` | "Bayar (Semua)" 1 meja |
| `handlePayOrder` | Bayar 1 pesanan saja |
| `handlePayMergedTarget` | Pindah ke meja tujuan (meja yang sudah digabung) |
| `handleUnmergeTable` | Lepas gabungan |
| `handleDeleteItem` / `handleUpdateItemQty` / `handleUpdateItemNotes` | Ubah isi pesanan |
| `handleEditVariant` / `handleChangeVariant` | Ganti varian item |
| `handlePaymentSuccess` | Bersih-bersih setelah lunas |
| `handleOpenShiftSuccess` | Setelah buka shift |

## BAGIAN 7 — Kirim semua ke tampilan
`return { ... }` = semua data + aksi di atas diserahkan ke `PosPage` untuk ditampilkan.

---

## Cara baca yang gampang
1. Mau tahu **apa yang muncul di layar** → BAGIAN 2 (data) + BAGIAN 3 (status meja).
2. Mau tahu **apa yang terjadi saat klik tombol** → cari `handle...`-nya di BAGIAN 6.
3. Mau tahu **apa yang dikirim ke server** → BAGIAN 5 (yang `...Mutation`).
