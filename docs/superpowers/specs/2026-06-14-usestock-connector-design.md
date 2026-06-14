# Spec: `useStock` — satu pintu akses stok di POS

Tanggal: 2026-06-14
Scope: **`useStock` saja.** (`useMenuDetail` + `useOpenShift` + PaymentModal = ditunda, sesi lain.)
Aturan kerja: basic, tetap di branch `feat/no-negative-stock`, edit langsung di folder kerja, tiap fase 1 commit + daftar file yang berubah.

---

## 1. Masalah

Logika stok POS sekarang **tersebar di 4 tempat**, masing-masing narik data stok / baca cart sendiri:

- `usePosData` — query stok sendiri + cek "boleh nambah nggak?"
- `MenuGrid` — baca cart + hitung sisa/habis tiap kartu menu
- `VariantPickerModal` (`VariantPicker` & `PaketPicker`) — query stok sendiri, dan angka `[N]` masih **absolut** (belum dikurangi yang di cart)
- `CartPanel` — baca cart + cek batas tombol "+"

Akibatnya: susah di-trace, dan angka "sisa" bisa beda antar tempat.

## 2. Solusi

Satu hook `hooks/useStock.ts` yang baca daftar stok + cart **sekali**, lalu kasih **3 fungsi** siap pakai. Semua komponen di atas berhenti narik stok sendiri → tinggal panggil `useStock()`.

`lib/stock.ts` **tetap fungsi murni (math)**. `useStock` cuma yang nyuapin data ke math itu.

### Isi `useStock` (3 fungsi)

- `remainingForMenu(menuId)` → sisa stok 1 SKU, **sudah dikurangi yang di cart**. `null` = tidak di-track.
- `isMenuSoldOut(menu)` → `true` kalau menu (simple/varian/paket) habis. Dipakai matiin kartu di `MenuGrid`.
- `isAtStockLimit(usage)` → `true` kalau nambah 1 unit lagi bakal nembus stok. Dipakai matiin tombol "+" (`CartPanel`) + guard saat nambah (`usePosData`).

```ts
// hooks/useStock.ts
// Satu-satunya pintu akses stok di POS. Baca daftar stok + cart sekali, lalu
// sediakan 3 fungsi. lib/stock.ts tetap math murni; useStock yang nyuapin data.

import { useQuery } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { useCartStore } from '@/stores/cartStore'
import { queryKeys } from '@/lib/queryKeys'
import {
  reservedStockByMenu,
  stockRemaining,
  usageAtStockLimit,
  resolveStockUsage,
} from '@/lib/stock'
import type { Menu } from '@/types'

export function useStock() {
  // 1 query — dipanggil di banyak komponen pun tetap 1 request (React Query dedupe by key).
  const { data: stockReferenceMenus = [] } = useQuery({
    queryKey: queryKeys.menusStockReference,
    queryFn: () => {
      return menuService.list({ activeOnly: true, includeStock: true, includeHidden: true })
    },
  })

  const cartItems = useCartStore((state) => state.items)
  const reservedByMenu = reservedStockByMenu(cartItems)

  function findStockMenu(menuId: number) {
    return stockReferenceMenus.find((menu) => {
      return menu.id === menuId
    })
  }

  function remainingForMenu(menuId: number) {
    const menu = findStockMenu(menuId)
    if (!menu) {
      return null
    }
    const reservedQuantity = reservedByMenu[menuId] ?? 0
    return stockRemaining(menu, reservedQuantity)
  }

  function isAtStockLimit(usage: { menuId: number; qty: number }[] | undefined) {
    return usageAtStockLimit(usage, findStockMenu, reservedByMenu)
  }

  function isMenuSoldOut(menu: Menu) {
    return isAtStockLimit(resolveStockUsage(menu))
  }

  return {
    remainingForMenu,
    isAtStockLimit,
    isMenuSoldOut,
  }
}
```

## 3. File yang berubah

**Baru:**
- `frontend/src/hooks/useStock.ts`

**Diubah:**
- `frontend/src/features/pos/usePosData.ts` — buang query stok sendiri + `addingExceedsStock`, ganti `useStock().isAtStockLimit`.
- `frontend/src/components/MenuGrid.tsx` — buang baca-cart + math stok, ganti `useStock().remainingForMenu` + `isMenuSoldOut`.
- `frontend/src/components/CartPanel.tsx` — buang reserved + `usageAtStockLimit` + prop `menus`, ganti `useStock().isAtStockLimit`. (render/edit cart TETAP pakai `useCartStore`.)
- `frontend/src/components/VariantPickerModal.tsx` — `VariantPicker` & `PaketPicker` buang query stok sendiri, ganti `useStock().remainingForMenu` → `[N]` jadi reserved-aware.
- `frontend/src/lib/stock.ts` — hapus `remainingForMenuId` **kalau sudah tidak dipakai** (biar tidak ada 2 cara hitung sisa).

**Tidak disentuh:** PaymentModal, OpenShiftDialog, Layout, backend, dan nama field tipe data (`qty`/`id`).

## 4. Perubahan perilaku

Cuma **satu** (selain ini, perilaku sama persis): angka `[N]` di picker varian/paket sekarang = `stok − yang sudah di cart`.
Contoh: stok Paha 3, di cart sudah 3 → picker tampil `[0]` + opsi Paha di-disable.

## 5. Cara verifikasi (bukan cuma "tes hijau")

1. **Tes math reserved-aware** — sebelum ngoding hook, aku tunjukin skenario angka ke kamu pakai bahasa biasa (mis. "Paha stok 3, cart 3 → sisa 0; cart 1 → sisa 2"), kamu setujui / tambahin, baru aku pastikan ada di `stock.test.ts`.
2. **Tes lama tetap lulus** — `tsc` + `vitest` + `build` + `lint` hijau = bukti aku tidak merusak perilaku lama.
3. **Kamu klik sendiri** (checklist di bawah). Ini bukti utama, bukan tes buatanku.

### Checklist klik buat kamu

- [ ] Menu porsi (mis. Paha) dipesan sampai stoknya 0 → kartu jadi "Habis" + tidak bisa diklik.
- [ ] Tambah 3 Paha ke cart → buka picker yang ada Paha-nya → muncul `[0]` + opsi Paha disable.
- [ ] Di cart, tombol "+" mati pas qty = stok.
- [ ] Klik kartu menu yang di cart sudah penuh stoknya → muncul toast "stok tidak cukup", tidak nambah.
- [ ] Menu non-stok (mis. minuman nonStock) → tidak ada batasan, normal.
- [ ] Paket yang makan beberapa SKU → batasnya ikut SKU yang paling sedikit.

## 6. Di luar scope (nanti, tugas sendiri)

`useMenuDetail`, `useOpenShift`, PaymentModal/CombineTable, rapikan callback 1-line di `cartStore.ts`, rename field `qty`→`quantity`.

## 7. Urutan kerja (tiap langkah 1 commit + verifikasi)

1. (kalau ada yang kurang) tambah skenario tes math reserved-aware + tunjukin ke kamu.
2. Bikin `hooks/useStock.ts`.
3. Pindah 4 consumer ke `useStock` (`usePosData`, `MenuGrid`, `CartPanel`, `VariantPickerModal`).
4. Hapus `remainingForMenuId` kalau sudah nganggur.
5. Verifikasi (`tsc`/`vitest`/`build`/`lint`) + kamu klik checklist.
6. Commit.
