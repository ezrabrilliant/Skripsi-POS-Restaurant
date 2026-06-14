# Rencana Implementasi: Rapikan Fitur POS — Controller (usePosData) + Struktur `features/`

> **Untuk eksekutor:** Rencana ini dieksekusi **inline, bertahap, dijelaskan** (bukan subagent). Tiap langkah kecil + verifikasi hijau sebelum lanjut. Centang (`- [ ]`) untuk melacak.

**Goal:** Mengeluarkan logika "Controller" (query, mutation, aksi, invalidasi) dari `POSPage.tsx` (703 baris) ke satu custom hook `usePosData`, dan memindah halaman POS ke `features/pos/` — supaya satu fitur mudah di-trace.

**Arsitektur:** Pola Laravel di React → `usePosData()` = Controller, `PosPage.tsx` = Blade page (tipis), komponen anak = partial view, `services/` = service layer (sudah ada). Struktur folder **hybrid** (`features/` untuk kode khusus fitur, folder bersama tetap).

**Tech Stack:** React 18, TypeScript, TanStack Query v5, Zustand, Vite, Vitest.

**Sifat:** Murni refactor — **perilaku aplikasi tidak berubah**. Pengaman regresi = `tsc` + `vitest` + `build` hijau tiap langkah, plus smoke browser di akhir.

**Spec:** `docs/superpowers/specs/2026-06-13-features-pos-controller-design.md`

---

## Peta file

| File                                      | Aksi                                                 | Tanggung jawab                                       |
| ----------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| `frontend/src/lib/queryKeys.ts`           | **Buat**                                             | Sumber-kebenaran queryKey (dipakai bersama)          |
| `frontend/src/pages/POSPage.tsx`          | **Pindah** → `frontend/src/features/pos/PosPage.tsx` | View (Blade page) tipis                              |
| `frontend/src/features/pos/usePosData.ts` | **Buat**                                             | Controller: state, query, mutation, aksi, invalidasi |
| `frontend/src/App.tsx`                    | **Ubah** (1 baris import)                            | Rute `/pos` menunjuk ke path baru                    |

Folder bersama **tidak disentuh**: `components/` (MenuGrid, CartPanel, VariantPickerModal, PaymentModal, OpenShiftDialog, OverdueShiftGate), `services/`, `stores/cartStore`, `design-system/`.

**Catatan refinement dari spec:** `showMobileCart` ternyata juga disentuh aksi bisnis (`createMutation.onSuccess`, `handlePaymentSuccess`), jadi **ikut masuk ke Controller** (bukan tinggal di View seperti dugaan awal). PosPage jadi murni View tanpa `useState` sama sekali.

---

## Task 1: Buat sumber-kebenaran queryKey

**Files:**
- Create: `frontend/src/lib/queryKeys.ts`

- [ ] **Step 1: Tulis file `queryKeys.ts`**

```ts
// Sumber-kebenaran semua queryKey TanStack Query.
// Sebelumnya queryKey ditulis sebagai string mentah yang diduplikasi di banyak file
// (rawan salah-ketik + sumber bug stale-cache). Dipusatkan di sini.
//
// queryKey bertingkat seperti alamat folder: dari umum → spesifik.
// invalidateQueries dengan key induk (mis. transactions.all = ['transactions'])
// otomatis mencakup semua turunannya (byTable / openTakeaway / openToday).
export const queryKeys = {
  menusPos: ['menus', 'pos'] as const,
  activeShifts: ['shifts', 'active'] as const,
  cashierDashboard: ['cashierDashboard'] as const,
  transactions: {
    all: ['transactions'] as const,
    byTable: (tableNumber: number | null) => ['transactions', 'byTable', tableNumber] as const,
    openTakeaway: ['transactions', 'openTakeaway'] as const,
    openToday: ['transactions', 'open-today'] as const,
  },
}
```

- [ ] **Step 2: Verifikasi tidak merusak apa-apa**

Run: `cd frontend && npx tsc -b`
Expected: exit 0 (file baru, belum dipakai — aman).

- [ ] **Step 3: Commit** (hanya jika Ezra minta commit)

```bash
git add frontend/src/lib/queryKeys.ts
git commit -m "refactor(pos): tambah queryKeys sebagai sumber-kebenaran queryKey"
```

---

## Task 2: Pakai `queryKeys` di POSPage (ganti string mentah, di tempat)

Belum pindah file. Tujuan: hilangkan string mentah `['transactions', ...]` dsb. di `POSPage.tsx`, ganti dengan `queryKeys.*`. Perilaku identik. Ini langkah kecil yang langsung kelihatan hasilnya.

**Files:**
- Modify: `frontend/src/pages/POSPage.tsx`

- [ ] **Step 1: Import queryKeys**

Tambahkan setelah baris import lib lain (sekitar baris 34):
```ts
import { queryKeys } from '@/lib/queryKeys'
```

- [ ] **Step 2: Ganti queryKey di 5 useQuery**

| Lama | Baru |
|---|---|
| `queryKey: ['menus', 'pos']` (b.98) | `queryKey: queryKeys.menusPos` |
| `queryKey: ['shifts', 'active']` (b.121) | `queryKey: queryKeys.activeShifts` |
| `queryKey: ['transactions', 'byTable', cart.tableNumber]` (b.132) | `queryKey: queryKeys.transactions.byTable(cart.tableNumber)` |
| `queryKey: ['transactions', 'openTakeaway']` (b.140) | `queryKey: queryKeys.transactions.openTakeaway` |
| `queryKey: ['transactions', 'open-today']` (b.150) | `queryKey: queryKeys.transactions.openToday` |

- [ ] **Step 3: Verifikasi**

Run: `cd frontend && npx tsc -b && npx vitest run`
Expected: tsc exit 0; vitest semua pass.

---

## Task 3: Ringkas invalidasi mutation jadi satu helper (di tempat)

Saat ini 4 mutation (`create`, `deleteItem`, `updateItem`, `changeVariant`) masing-masing menempel 4–5 baris `invalidateQueries` yang sama. Kita ganti dengan **satu fungsi lokal**. `queryKeys.transactions.all` (prefix `['transactions']`) otomatis mencakup byTable + openTakeaway + openToday → 3 baris jadi 1.

**Files:**
- Modify: `frontend/src/pages/POSPage.tsx`

- [ ] **Step 1: Tambah helper lokal di dalam komponen** (setelah `const queryClient = useQueryClient()`, sekitar b.42)

```ts
// Cache yang basi setelah pesanan dibuat/diubah/dihapus. Dikumpulkan di SATU tempat
// supaya tiap mutation tidak perlu mengulang daftar invalidasi (sumber bug stale-cache).
// queryKeys.transactions.all = prefix ['transactions'] → mencakup byTable + openTakeaway + openToday.
const invalidateAfterOrderChange = () => {
  queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
  queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
  queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
}
```

- [ ] **Step 2: Ganti badan invalidasi di 4 mutation**

Di `createMutation.onSuccess` (b.177-183), `deleteItemMutation.onSuccess` (b.203-208), `updateItemMutation.onSuccess` (b.222-226), `changeVariantMutation.onSuccess` (b.251-254): hapus baris-baris `queryClient.invalidateQueries({ queryKey: ['...'] })`, ganti dengan satu pemanggilan:
```ts
invalidateAfterOrderChange()
```
Pertahankan baris non-invalidasi (mis. `cart.clearItems()`, `setInputMode(false)`, `setVariantEdit(null)`, `toast.success(...)`).

Di `handleSubmitAndPay` (b.343-344) yang punya invalidasi parsial inline, ganti juga dengan `invalidateAfterOrderChange()` (lebih lengkap, aman — hanya menyegarkan lebih banyak).

- [ ] **Step 3: Verifikasi**

Run: `cd frontend && npx tsc -b && npx vitest run`
Expected: tsc exit 0; vitest pass. Perilaku identik (invalidasi tetap mencakup set yang sama atau lebih).

---

## Task 4: Pindahkan file ke `features/pos/PosPage.tsx`

**Files:**
- Move: `frontend/src/pages/POSPage.tsx` → `frontend/src/features/pos/PosPage.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Pindah file via git (pertahankan history)**

```bash
cd frontend && mkdir -p src/features/pos && git mv src/pages/POSPage.tsx src/features/pos/PosPage.tsx
```

- [ ] **Step 2: Ganti nama fungsi komponen**

Di `src/features/pos/PosPage.tsx` b.39: `export default function POSPage() {` → `export default function PosPage() {`

- [ ] **Step 3: Perbarui import rute di App.tsx**

Cari baris `import POSPage from ...` (atau `const POSPage = lazy(...)`) di `src/App.tsx`, ubah path ke `@/features/pos/PosPage` dan nama ke `PosPage`. Perbarui juga penggunaannya di `<Route ... element={<PosPage .../>}>` (b.76-77 area). Catatan: import lib internal POS (`@/components/...`, `@/services/...`, `@/lib/...`) **tidak berubah** karena pakai alias `@/`.

- [ ] **Step 4: Verifikasi**

Run: `cd frontend && npx tsc -b && npx vitest run && npm run build`
Expected: semua exit 0. (Pure move — perilaku identik.)

---

## Task 5: Ekstrak Controller ke `usePosData.ts`

Pindahkan SEMUA logika non-JSX dari `PosPage.tsx` ke `usePosData.ts`; `PosPage` jadi View murni yang memanggil `const pos = usePosData()`.

**Files:**
- Create: `frontend/src/features/pos/usePosData.ts`
- Modify: `frontend/src/features/pos/PosPage.tsx`

- [ ] **Step 1: Buat `usePosData.ts` dengan kerangka berikut**

Pindahkan verbatim dari `PosPage.tsx` ke dalam fungsi `usePosData`: semua `useState` (b.46-66, termasuk `showMobileCart`), `const cart = useCartStore()` (b.68), kedua `useEffect` (b.71-90), 5 `useQuery` (b.93-154), `singleActiveShift` (b.127), 2 perhitungan (`cartQtyByMenu` b.112-118, `occupiedTables` b.155-163), `today` (b.148), derived mode (`isDineInViewMode`/`isTakeawayViewMode`/`isViewMode` b.167-171), 4 mutation (b.173-258), helper `invalidateAfterOrderChange` + `buildCreatePayload`, semua fungsi `handle*` (b.261-446), `overdueShift` (b.474) dan `totalItems` (b.448). `navigate`, `queryClient`, `toast`, `confirm`, `user` juga dipanggil di dalam hook.

```ts
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { shiftService } from '@/services/shiftService'
import { transactionService } from '@/services/transactionService'
import { useCartStore, cartItemCount } from '@/stores/cartStore'
import { resolveStockUsage } from '@/lib/stock'
import { useAuthStore } from '@/stores/authStore'
import { queryKeys } from '@/lib/queryKeys'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'
import type { Menu, Transaction, TransactionItem } from '@/types'
import type { VariantPickResult } from '@/components/VariantPickerModal'

export function usePosData() {
  // ... (semua state, query, mutation, derived, handler dipindah ke sini verbatim) ...

  // di akhir, kembalikan satu objek berisi yang dipakai View:
  return {
    // router & info
    navigate,
    user,
    // data
    menus, menusLoading,
    activeShifts, shiftLoading, singleActiveShift, overdueShift,
    activeOrders, openTakeaways,
    cartQtyByMenu, occupiedTables,
    isViewMode, totalItems,
    // state modal/UI yang dibaca View
    showMobileCart, setShowMobileCart,
    pickerMenu, setPickerMenu,
    showOpenShiftDialog, setShowOpenShiftDialog,
    variantEdit, setVariantEdit,
    paymentTransactionId, paymentTableNumber, paymentCandidates,
    setPaymentTransactionId, setPaymentTableNumber, setPaymentCandidates,
    // status mutation (untuk disabled/loading di View)
    isCreating: createMutation.isPending,
    isDeletingItem: deleteItemMutation.isPending,
    isUpdatingItem: updateItemMutation.isPending,
    // aksi (View tidak memanggil mutation langsung)
    handleMenuClick, handlePickerConfirm, handleSubmit, handleSubmitAndPay,
    handleAddPesanan, handleCancelInput, handlePayTable, handlePayOrder,
    handleDeleteItem, handleUpdateItemQty, handleUpdateItemNotes,
    handleEditVariant, handlePaymentSuccess, handleChangeVariant,
  }
}
```

- [ ] **Step 2: Tambah aksi `handleChangeVariant`** (supaya View tidak memanggil `changeVariantMutation.mutate` langsung di JSX, b.596-604)

```ts
const handleChangeVariant = (result: VariantPickResult) => {
  if (!variantEdit) return
  changeVariantMutation.mutate({
    transactionId: variantEdit.transactionId,
    itemId: variantEdit.itemId,
    variantId: result.variantId ?? null,
    paketChoices: result.paketChoices ?? undefined,
    preferences: result.preferences ?? undefined,
  })
}
```

- [ ] **Step 3: Ubah `PosPage.tsx` jadi View murni**

Hapus semua logika yang sudah pindah; sisakan import komponen/ikon/primitive + sub-komponen `ShiftGate` (tetap di file ini sebagai view lokal). Awal komponen jadi:
```tsx
export default function PosPage() {
  const pos = usePosData()

  if (!pos.shiftLoading && pos.activeShifts.length !== 1) {
    return ( /* ShiftGate + OpenShiftDialog, pakai pos.* */ )
  }
  if (!pos.shiftLoading && pos.overdueShift) {
    return <OverdueShiftGate shift={pos.overdueShift} onGoToSettlement={() => pos.navigate('/settlement')} />
  }

  return ( /* JSX utama: ganti tiap referensi langsung jadi pos.* (mis. pos.menus,
             pos.handleMenuClick, pos.isCreating, pos.occupiedTables, dst.) */ )
}
```
Di modal edit varian (b.591-607), ganti `onConfirm={(result) => changeVariantMutation.mutate({...})}` menjadi `onConfirm={pos.handleChangeVariant}`. Ganti `createMutation.isPending` → `pos.isCreating`, `deleteItemMutation.isPending` → `pos.isDeletingItem`, `updateItemMutation.isPending` → `pos.isUpdatingItem`.

- [ ] **Step 4: Verifikasi penuh**

Run: `cd frontend && npx tsc -b && npx vitest run && npm run build`
Expected: semua exit 0.

- [ ] **Step 5: Commit** (jika Ezra minta)

```bash
git add frontend/src/features/pos/ frontend/src/App.tsx
git commit -m "refactor(pos): ekstrak Controller ke usePosData + pindah ke features/pos"
```

---

## Task 6: Bersih-bersih akhir & kebacaan

**Files:**
- Modify: `frontend/src/features/pos/usePosData.ts`, `frontend/src/features/pos/PosPage.tsx`

- [ ] **Step 1: Lepas `useMemo` yang tidak perlu** (skala restoran kecil — utamakan kebacaan)

`cartQtyByMenu` (b.112) dan `occupiedTables` (b.155): ubah dari `useMemo(() => {...}, [dep])` jadi perhitungan polos. Ganti nama agar deskriptif (tanpa singkatan):
```ts
const cartQuantityByMenu: Record<number, number> = {}
for (const cartItem of cart.items) {
  cartQuantityByMenu[cartItem.menuId] = (cartQuantityByMenu[cartItem.menuId] ?? 0) + cartItem.qty
}

const occupiedTableNumbers = new Set<number>()
for (const transaction of openDineInToday) {
  if (transaction.tableNumber !== null && transaction.mergedIntoId === null) {
    occupiedTableNumbers.add(transaction.tableNumber)
  }
}
```
Perbarui nama yang dipakai di `return` + di `PosPage` (`cartQtyByMenu`→`cartQuantityByMenu`, `occupiedTables`→`occupiedTableNumbers`). Hapus `useMemo` dari import bila tak terpakai lagi.

- [ ] **Step 2: Sapu singkatan tersisa**

Di `buildCreatePayload` (b.315) ganti `cart.items.map((it) => ...)` → `cart.items.map((cartItem) => ...)` dan referensi `it.` → `cartItem.`. Pastikan tidak ada variabel 1-huruf/loop 1-baris di file POS yang baru.

- [ ] **Step 3: Verifikasi penuh**

Run: `cd frontend && npx tsc -b && npx vitest run && npm run build`
Expected: semua exit 0.

- [ ] **Step 4: Smoke browser manual** (regresi perilaku — wajib karena PosPage tak punya unit test)

Jalankan `npm run dev`, buka `/pos`, cek: pilih menu (simple + varian) → cart terisi; Simpan pesanan; tambah pesanan ke meja terisi; edit qty/notes/varian item; Bayar (single + gabungan). Pastikan stok & daftar pesanan ter-update seperti sebelum refactor.

- [ ] **Step 5: Commit** (jika Ezra minta)

```bash
git add frontend/src/features/pos/
git commit -m "refactor(pos): lepas useMemo tak perlu + nama deskriptif penuh"
```

---

## Self-review (sudah dilakukan saat menulis rencana)

- **Cakupan spec:** queryKeys (Task 1-2), Controller `usePosData` (Task 5), struktur `features/` (Task 4), tanpa-singkatan + lepas useMemo (Task 6), invalidasi terpusat (Task 3). ✓
- **Konsistensi nama:** `usePosData`, `PosPage`, `invalidateAfterOrderChange`, `cartQuantityByMenu`, `occupiedTableNumbers`, `handleChangeVariant`, `isCreating/isDeletingItem/isUpdatingItem` dipakai konsisten antar-task. ✓
- **Tanpa placeholder:** tiap langkah punya perintah + kode/instruksi konkret + ekspektasi hasil. ✓
- **Pengaman regresi:** `tsc` + `vitest` + `build` tiap task; smoke browser di Task 6. ✓
