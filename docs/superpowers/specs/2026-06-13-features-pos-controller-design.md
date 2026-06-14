# Desain: Rapikan Fitur POS — Pola "Controller" (custom hook) + Struktur `features/`

Tanggal: 2026-06-13
Status: Menunggu review Ezra
Skup: **Fitur POS saja** (sebagai contoh tertata pertama; pola ini bisa dipakai ulang ke fitur lain nanti)

---

## 1. Masalah yang diselesaikan

Keluhan asal: **susah men-trace satu fitur** — dari blok kode mana, nyambung ke mana, endpoint-nya apa.

Akar masalahnya (terbukti dari kode):

- `pages/POSPage.tsx` = **703 baris** yang menggumpalkan semua jadi satu: 10 `useState`, 5 `useQuery`, 4 `useMutation`, 2 perhitungan, dan ~14 fungsi aksi.
- Logika "Controller" (ambil data + aksi + invalidasi cache) **bocor ke dalam View**. Di Laravel ini mustahil (Blade tidak boleh query); di React tidak ada yang melarang, jadi menumpuk di sini.
- `invalidateQueries` ditulis ulang manual di tiap mutation (4–6 baris yang sama, diulang 4×) → sumber bug stale-cache (mis. bayar 47k→77k).

## 2. Jembatan mental: Laravel → React

| Laravel (familiar) | React (rencana) | Tugas |
|---|---|---|
| Controller | `usePosData()` (custom hook) | Ambil data via service, simpan state, sediakan aksi + invalidasi |
| Blade page / layout | `PosPage.tsx` | Panggil controller, susun (`@include`) komponen anak |
| Blade partial | `MenuGrid`, `CartPanel`, dll. | View murni: props masuk → event keluar |
| Service / Repository | `services/transactionService.ts` dll. | Bicara ke endpoint (sudah ada, sudah benar) |

Alur satu arah yang gampang di-trace:

```
services/*            (bicara endpoint)
   ↑
usePosData()          ← Controller: SEMUA query + aksi + invalidate di sini
   ↑
PosPage               ← panggil hook, bagikan data ke anak
   ↓
MenuGrid / CartPanel  ← View murni
```

## 3. Pilihan struktur folder: Hybrid (#3)

Mengikuti pola lumrah di aplikasi React produksi (mirip Feature-Sliced Design):

- Kode **khusus satu fitur** → `src/features/<nama>/`
- Kode **dipakai ≥2 fitur** → tetap di folder bersama (`components/`, `services/`, `lib/`, `design-system/`)

Alasan tidak pakai feature-folder murni: hasil audit menunjukkan komponen POS dipakai luas di fitur lain
(`MenuGrid`→MenuJualTab; `CartPanel`→ActiveOrdersView, Layout; `VariantPickerModal`→ActiveOrdersView;
`OpenShiftDialog`/`OverdueShiftGate`→CashierDashboard, HistoryPage). Memindahnya akan memutus banyak import.

## 4. Struktur yang dituju

```
src/
  features/
    pos/
      PosPage.tsx        ← VIEW (Blade page): tipis, panggil controller + susun komponen
      usePosData.ts      ← CONTROLLER: semua query, mutation, aksi, invalidate, perhitungan
  lib/
    queryKeys.ts         ← BARU: sumber-kebenaran queryKey (dipakai bersama, anti salah-ketik)
  components/            ← TETAP (balok bersama): MenuGrid, CartPanel, VariantPickerModal,
                            PaymentModal, OpenShiftDialog, OverdueShiftGate, ...
  services/              ← TETAP: transactionService, menuService, shiftService, ...
  stores/                ← TETAP: cartStore (dipakai POS + Layout + ActiveOrdersView)
  design-system/         ← TETAP
```

### Yang dipindahkan ke `usePosData.ts` (Controller)
- 5 `useQuery`: menu POS, shift aktif, pesanan aktif (per meja), takeaway terbuka, dine-in hari ini
- 4 `useMutation` (create / deleteItem / updateItem / changeVariant) **beserta invalidasinya**, diringkas lewat `queryKeys`
- Fungsi aksi: `handleMenuClick`, `handlePickerConfirm`, `handleSubmit`, `handleSubmitAndPay`,
  `handleAddPesanan`, `handleCancelInput`, `handlePayTable`, `handlePayOrder`, `handleDeleteItem`,
  `handleUpdateItemQty`, `handleUpdateItemNotes`, `handleEditVariant`, `handlePaymentSuccess`
- Perhitungan turunan: `cartQuantityByMenu`, `occupiedTableNumbers`
- State data/bisnis: `paymentTransactionId`, `paymentTableNumber`, `paymentCandidates`, `inputMode`,
  `pickerMenu`, `variantEdit`, `showOpenShiftDialog`
- `return` satu objek rapi berisi data + aksi yang dipakai View

### Yang tetap di `PosPage.tsx` (View)
- JSX tata letak (susunan `<MenuGrid/>`, `<CartPanel/>`, modal-modal)
- State **kosmetik murni** saja (mis. `showMobileCart`) — tidak ikut ke Controller
- Bentuk akhir kira-kira:
  ```tsx
  function PosPage() {
    const pos = usePosData()
    return ( /* susun komponen pakai data & aksi dari pos */ )
  }
  ```

### `lib/queryKeys.ts` (baru, bersama)
Satu sumber kebenaran untuk queryKey, mengganti string mentah yang tersebar:
```ts
export const queryKeys = {
  menusPos: ['menus', 'pos'] as const,
  transactions: {
    all: ['transactions'] as const,                                  // prefix → mencakup semua di bawah
    byTable: (tableNumber: number) => ['transactions', 'byTable', tableNumber] as const,
    openTakeaway: ['transactions', 'openTakeaway'] as const,
    openToday: ['transactions', 'open-today'] as const,
  },
  activeShifts: ['shifts', 'active'] as const,
  cashierDashboard: ['cashierDashboard'] as const,
  ownerReport: ['ownerReport'] as const,
}
```
Pada `usePosData`, invalidasi pasca-aksi cukup ditulis **sekali** dan dipakai semua mutation. Sesuai keputusan
domain: setelah pembayaran/perubahan transaksi, segarkan **transaksi + menu POS + dashboard kasir + shift aktif + laporan owner**.

## 5. Konvensi penulisan (wajib)
- **Tanpa singkatan.** Nama variabel/fungsi panjang & deskriptif (`reservedStockPerMenu`, `cartQuantityByMenu`, `occupiedTableNumbers`, `handleMenuCardClick`).
- **Loop selalu `{ }` eksplisit**, badan jelas, tidak dipadatkan jadi 1 baris.
- `useMemo` dilepas jika perhitungannya ringan (skala restoran kecil) — utamakan kebacaan > optimasi.
- Istilah teknis Inggris dibiarkan apa adanya (controller/hook/view), bukan dipaksa-terjemah.

## 6. Sifat & jaminan
- **Murni rapikan struktur (refactor)** — perilaku aplikasi tidak berubah sama sekali.
- Dikerjakan **bertahap**, tiap langkah dijelaskan agar Ezra paham.
- **Verifikasi tiap langkah**: `tsc` + `vitest` + `build` wajib hijau. Kalau merah, berhenti & jelaskan.
- Satu baris import rute di `App.tsx` diperbarui ke path `features/pos/PosPage`.

## 7. Di luar skup (sengaja ditunda)
- Memindah komponen bersama ke folder `shared/` (pola ketat) — tidak sekarang.
- Reorganisasi fitur lain (Menu, Settlement, dll.) — menyusul setelah pola POS terbukti enak.
- Migrasi ke Next.js — **tidak dilakukan** (tidak menyelesaikan masalah trace; menambah kompleksitas server/client).

## 8. Kriteria sukses
- Buka `usePosData.ts` → seluruh data, aksi, dan endpoint fitur POS terbaca di satu tempat.
- `PosPage.tsx` jadi tipis & mudah dibaca (target < ~150 baris JSX tata letak).
- Tidak ada `invalidateQueries` string-mentah yang diduplikasi di POS.
- `tsc` + `vitest` + `build` hijau; perilaku aplikasi identik dengan sebelumnya.
