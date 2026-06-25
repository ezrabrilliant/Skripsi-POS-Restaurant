# Rencana: Halaman "Tutup Kasir" jadi Riwayat + Modal

Tanggal: 2026-06-16 · Status: ✅ SELESAI (kode) — tsc 0 · vitest 83/83 · build OK · eslint 0. Belum commit, belum tes browser. · Frontend-only (tanpa backend/migrasi)

## Masalah

Halaman `/settlement` ("Tutup Kasir") sekarang cuma satu form "kerjakan sekarang".
Tidak ada riwayat tutup kasir sebelumnya. Owner sudah punya tabel "Riwayat Setoran"
di `/laporan`, tapi kasir tidak. Ezra ingin halaman ini jadi:

* Halaman utamanya = **riwayat** tutup kasir (rincian uang + bank, seperti tampilan
  setelah selesai tutup kasir).
* Aksi tutup kasir-nya sendiri pindah ke **tombol → modal**.

## Keputusan (hasil diskusi)

1. Rincian saat klik baris riwayat → **baris memanjang (accordion)**, bukan popup.
2. Tombol "Tutup Kasir" buka **modal** yang menangani **seluruh alur** (4 mode lama).
3. Filter daftar **meniru /history**: chip cepat (Hari Ini/1 Minggu/1 Bulan/3 Bulan) +
   tanggal Dari–Sampai + dropdown Status. Desktop inline, mobile pakai `Sheet`.
4. Daftar menampilkan **semua setoran** untuk semua role (konsisten /history; resto kecil).

## Yang sudah dipastikan dari kode

* `settlementService.list({})` mengembalikan **detail lengkap** tiap setoran
  (`methodCounts` + `bankBreakdown`) → accordion bisa langsung render rincian, tanpa
  fetch tambahan per baris.
* Backend `list` tidak punya filter rentang tanggal (cuma date/month) → filter
  rentang dilakukan **di frontend** (jumlah setoran kecil, \~1 per hari). Tanpa ubah backend.
* Modal pakai primitive `Dialog` (sama seperti VariantPickerModal).

## Rencana file (kecil & terpisah, pola Controller seperti POS)

| File                                                      | Peran                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `lib/settlementHistory.ts` (baru)                         | Fungsi murni `filterSettlements(list, {fromDate,toDate,status})` + test.              |
| `components/shifts/SettlementDetail.tsx` (baru, pindahan) | Tabel rincian metode + bank. Dipakai accordion DAN mode "sudah disetor" di modal.     |
| `components/shifts/BlindCountForm.tsx` (baru, pindahan)   | Form hitung uang fisik.                                                               |
| `components/shifts/CloseKasirModal.tsx` (baru)            | `Dialog` berisi seluruh alur tutup kasir (4 mode), pakai `useSettlement` + `preview`. |
| `pages/SettlementPage.tsx`                                | View tipis: header + tombol + filter + daftar accordion.                              |

## Alur data

* Halaman: `settlementService.list({})` → `filterSettlements(...)` → accordion.
* Modal: `useSettlement()` + `settlementService.preview(date)` (pindahan dari `SettlementFlow`).
* Refresh: submit/close sukses → `invalidateQueries(['settlements'])`.

## Urutan kerja (bertahap, satu file per langkah)

1. `lib/settlementHistory.ts` + `settlementHistory.test.ts` (fungsi murni dulu).
2. `components/shifts/SettlementDetail.tsx` (pindahkan tabel rincian dari SettlementPage).
3. `components/shifts/BlindCountForm.tsx` (pindahkan form).
4. `components/shifts/CloseKasirModal.tsx` (rakit alur tutup kasir di Dialog).
5. `pages/SettlementPage.tsx` (rombak jadi riwayat + filter + tombol).
6. Verifikasi: `tsc` + `vitest` + `build` hijau.

## Verifikasi

Frontend-only → tanpa migrasi. Komentar bahasa sederhana (sudut pandang kasir).
