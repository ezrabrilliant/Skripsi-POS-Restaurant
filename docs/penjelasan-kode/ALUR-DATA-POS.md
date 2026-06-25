# 🔀 Alur Data POS: Menu → Stok → Keranjang

> Jejak data di halaman Kasir (`/pos`), tiap hop disertai cuplikan kode **persis dari file** + nomor baris.
>
> **Lingkup:** Menu → Stok → Keranjang (termasuk pengecekan stok & perubahan stok). Pembayaran ditunda ke dokumen berikutnya.
>
> Dibuat 2026-06-17 · Diperdalam 2026-06-18.

***

## Daftar isi

1. [Menu ditampilkan (MenuGrid)](#1-menu-ditampilkan-menugrid)
2. [Sistem stok di layar (useStock + lib/stock)](#2-sistem-stok-di-layar-usestock--libstock)
3. [Klik menu → Keranjang](#3-klik-menu--keranjang)
4. [Di dalam keranjang](#4-di-dalam-keranjang)
5. [Menambah ke keranjang TIDAK mengubah stok database](#5-menambah-ke-keranjang-tidak-mengubah-stok-database)
6. [Kapan stok database berubah? (decrement / increment)](#6-kapan-stok-database-berubah-decrement--increment)
7. [Lingkaran tertutup: layar ikut update](#7-lingkaran-tertutup-layar-ikut-update)
8. [Bersambung: Pembayaran](#8-bersambung-pembayaran)

***

## 1. Menu ditampilkan (MenuGrid)

### 1.1 Dari mana daftar menu datang?

`queryKeys.menusPos` itu **kunci cache** (cuma label), sedangkan **`menus`** itu **variabel datanya** — inilah yang dioper ke MenuGrid.

**Langkah 1 — ambil dari server, simpan ke** **`menus`** — [usePosData.ts:114-122](../../frontend/src/features/pos/usePosData.ts#L114):

```TypeScript
const { data: menus = [], isLoading: menusLoading } = useQuery({
  queryKey: queryKeys.menusPos,// label cache (dipakai lagi saat invalidate, line 214)
  queryFn: () =>
    menuService.list({         // → GET /api/menus
      activeOnly: true,
      includeStock: true,      // tiap menu bawa portionStock.currentQty (stok DB)
      includePopularity: true, // tiap menu bawa salesCount (urutan laris)
    }),
})
```

**Langkah 2 —** **`usePosData`** **mengembalikan** **`menus`** — [usePosData.ts:604-606](../../frontend/src/features/pos/usePosData.ts#L604) (potongan dari objek `return`):

```TypeScript
// data utama untuk ditampilkan
menus,
menusLoading,
```

**Langkah 3 —** **`PosPage`** **memasang** **`menus`** **jadi prop MenuGrid** — [PosPage.tsx:71](../../frontend/src/features/pos/PosPage.tsx#L71):

```TSX
<MenuGrid menus={pos.menus} onMenuClick={pos.handleMenuClick} loading={pos.menusLoading} />
```

Rantai: `useQuery` (114) → variabel `menus` → `return { menus }` (605) → `pos.menus` → `<MenuGrid menus={...} />` (71).

> Kenapa cari `queryKeys.menusPos` cuma ketemu 2: itu **alamat lemari cache**, dipakai saat menaruh data (`useQuery`, baris 115) & saat menyuruh ambil ulang (`invalidateAfterOrderChange`, baris 214). Untuk melacak aliran datanya, cari variabel `menus` atau `<MenuGrid`.

### 1.2 MenuGrid menyaring & mengurutkan

Dihitung tiap render — [MenuGrid.tsx:80-105](../../frontend/src/components/MenuGrid.tsx#L80):

```TypeScript
let visibleMenus = menus.filter((menu) => menu.isActive && menu.posVisible !== false)
if (activeCategory !== 'all') {
  visibleMenus = visibleMenus.filter((menu) => menu.category === activeCategory)
}
if (search.trim()) {
  const query = search.toLowerCase()
  visibleMenus = visibleMenus.filter((menu) => menu.name.toLowerCase().includes(query))
}
// Urutan kartu: menu habis didorong ke bawah, lalu yang paling laris di atas,
// dan abjad kalau seri.
const filtered = [...visibleMenus].sort((menuA, menuB) => {
  const menuAOutOfStock = stock.isMenuSoldOut(menuA)
  const menuBOutOfStock = stock.isMenuSoldOut(menuB)
  // 1) Yang habis didorong ke bawah.
  if (menuAOutOfStock !== menuBOutOfStock) {
    return menuAOutOfStock ? 1 : -1
  }
  const menuASales = menuA.salesCount ?? 0
  const menuBSales = menuB.salesCount ?? 0
  // 2) Kalau sama-sama ada (atau sama-sama habis), yang lebih laris di atas.
  if (menuASales !== menuBSales) {
    return menuBSales - menuASales
  }
  // 3) Kalau penjualannya sama, urut abjad.
  return menuA.name.localeCompare(menuB.name)
})
```

### 1.3 Badge stok & kartu yang dimatikan

Untuk tiap kartu — [MenuGrid.tsx:161-178](../../frontend/src/components/MenuGrid.tsx#L161):

```TSX
{filtered.map((menu) => {
  // Sisa stok (sudah dikurangi isi keranjang) untuk badge; status habis untuk mematikan kartu.
  const remaining = stock.remainingForMenu(menu.id)
  // kalau abis, card di disable
  const isOutOfStock = stock.isMenuSoldOut(menu)
  const badge = stockBadge(menu, remaining ?? 0)
  // Badge jenis menu: "Paket" / "Varian" / tidak ada.
  const kindBadge =
    menu.kind === 'paket'
      ? 'Paket'
      : menu.kind === 'variant'
        ? 'Varian'
        : null
  return (
    <button
      key={menu.id}
      //
      onClick={() => onMenuClick(menu)}
```

`onMenuClick(menu)` mengirim seluruh objek `Menu` ke atas; `disabled={isOutOfStock}` mematikan kartu kalau habis. Fungsi `stockBadge` (di file yang sama) cuma memberi badge untuk `stockType === 'portion'`: `remaining <= 0` → "Habis", `remaining <= minStock` → "Sisa N", selain itu hijau.

> MenuGrid tidak memutuskan apa-apa. Ia menampilkan + memanggil `onMenuClick(menu)`. Keputusan biasa/varian/paket ada di `usePosData.handleMenuClick` (bagian 3). `onMenuClick` di-pass dari `PosPage` = `pos.handleMenuClick`.

***

## 2. Sistem stok di layar (useStock + lib/stock)

Ada **dua "stok" berbeda** — bagian ini soal yang KIRI:

|              | Stok tampilan (layar)                      | Stok asli (database)                  |
| ------------ | ------------------------------------------ | ------------------------------------- |
| Apa          | angka "Sisa N / Habis", tombol `+` mati    | `PortionStock.currentQty` di MySQL    |
| Berubah saat | klik `+`/`-` di keranjang (belum disimpan) | pesanan disubmit / void / item diedit |
| Sifat        | cuma hitungan, tidak menyentuh DB          | permanen                              |

### 2.1 One Gate: useStock

Sumber data + baca keranjang — [useStock.ts:31-49](../../frontend/src/hooks/useStock.ts#L31):

```TypeScript
const {
  data: stockReferenceMenus = []
} =
useQuery({
  queryKey: queryKeys.menusStockReference,
  queryFn: () => {
    return menuService.list({
      activeOnly: true,
      includeStock: true,
      includeHidden: true,
    })
  },
})

// Total tiap SKU yang sudah dipesan di keranjang (termasuk lewat paket/varian).
const cartItems = useCartStore((state) => {
  return state.items
})
const reservedByMenu = reservedStockByMenu(cartItems)
```

Bedanya dengan §1.1: di sini `includeHidden: true` (supaya SKU tersembunyi ikut). Kunci cache-nya sama di mana pun dipanggil → tetap 1 permintaan ke server (digabung React Query).

### 2.2 Empat fungsi yang disediakan useStock

[useStock.ts:57-81](../../frontend/src/hooks/useStock.ts#L57):

```TypeScript
// Sisa stok 1 SKU SETELAH dikurangi yang sudah di keranjang. null = tidak di-track.
function remainingForMenu(menuId: number) {
  const menu = findStockMenu(menuId)
  if (!menu) {
    return null
  }
  const reservedQuantity = reservedByMenu[menuId] ?? 0
  const remaining = stockRemaining(menu, reservedQuantity)
  if (remaining === null) {
    return null
  }
  // Jangan tampilkan negatif (bisa kejadian kalau stok keburu diabisin user lain).
  return Math.max(0, remaining)
}

// true kalau menambah 1 unit (dengan pemakaian stok ini) akan menembus stok
// target mana pun. Dipakai untuk menonaktifkan tombol "+" dan menahan penambahan.
function isAtStockLimit(usage: { menuId: number; qty: number }[] | undefined) {
  return usageAtStockLimit(usage, findStockMenu, reservedByMenu)
}

// true kalau menu (simple/varian/paket) sudah habis. Dipakai menonaktifkan kartu menu.
function isMenuSoldOut(menu: Menu) {
  return isAtStockLimit(resolveStockUsage(menu))
}
```

`shortageNames(usage)` — [useStock.ts:87-101](../../frontend/src/hooks/useStock.ts#L87) — mengembalikan nama SKU yang sisa-nya MINUS (over-pesan), untuk menandai baris keranjang yang perlu dihapus.

### 2.3 Hitungan murni di lib/stock.ts

[stock.ts:95-100](../../frontend/src/lib/stock.ts#L95):

```TypeScript
/** Sisa stok porsi setelah dikurangi yang sudah dipesan (`reserved`).
 *  null = menu ini stoknya tidak dilacak. */
export function stockRemaining(menu: Menu, reserved = 0): number | null {
  if (menu.stockType !== 'portion' || !menu.portionStock) return null
  return menu.portionStock.currentQty - reserved
}
```

[stock.ts:84-93](../../frontend/src/lib/stock.ts#L84):

```TypeScript
/** Total tiap SKU yang sudah dipesan di keranjang (per menuId). */
export function reservedStockByMenu(items: CartItem[]): Record<number, number> {
  const reservedByMenu: Record<number, number> = {}
  for (const item of items) {
    for (const usage of item.stockUsage ?? []) {
      reservedByMenu[usage.menuId] = (reservedByMenu[usage.menuId] ?? 0) + usage.qty * item.qty
    }
  }
  return reservedByMenu
}
```

[stock.ts:111-123](../../frontend/src/lib/stock.ts#L111):

```TypeScript
export function usageAtStockLimit(
  usage: { menuId: number; qty: number }[] | undefined,
  menuById: (id: number) => Menu | undefined,
  reserved: Record<number, number>,
): boolean {
  for (const target of usage ?? []) {
    const menu = menuById(target.menuId)
    if (!menu) continue
    const remaining = stockRemaining(menu, reserved[target.menuId] ?? 0)
    if (remaining !== null && remaining < target.qty) return true
  }
  return false
}
```

`resolveStockUsage` — bagian varian + menu biasa, [stock.ts:56-74](../../frontend/src/lib/stock.ts#L56):

```TypeScript
  if (menu.kind === 'variant' && variantId != null && menu.variants) {
    const target = menu.variants.find((variant) => variant.id === variantId)?.stockTargetMenuId ?? null
    if (target == null) {
      return []
    }
    return [
      {
        menuId: target,
        qty: 1,
      },
    ]
  }
  return [
    {
      menuId: menu.id,
      qty: 1,
    },
  ]
}
```

(Bagian paket di atasnya, [stock.ts:23-55](../../frontend/src/lib/stock.ts#L23): kumpulkan stok tiap komponen lewat `mergeUsage`.)

> Inti: sisa stok di layar = `currentQty − reserved`, dihitung ULANG tiap render. Tidak ada angka yang "dikurangi" di layar — disimpulkan dari rumus.

***

## 3. Klik menu → Keranjang

### 3.1 `handleMenuClick(menu)` — [usePosData.ts:346-367](../../frontend/src/features/pos/usePosData.ts#L346)

```TypeScript
const handleMenuClick = (menu: Menu) => {
  if (rejectIfMergedAway()) return
  if (rejectIfTablePartiallyPaid()) return
  if (menu.kind === 'variant' || menu.kind === 'paket') {
    setPickerMenu(menu)
    return
  }
  const stockUsage = resolveStockUsage(menu)
  if (stock.isAtStockLimit(stockUsage)) {
    toast.error(`Stok ${menu.name} tidak cukup`)
    return
  }
  // Masukkan ke keranjang + langsung buka keranjang supaya kasir lihat.
  setInputMode(true)
  cart.addItem({
    menuId: menu.id,
    menuName: menu.name,
    price: menu.price,
    subOptionsSelected: null,
    stockUsage,
  })
}
```

Pengecekan stok = baris `if (stock.isAtStockLimit(stockUsage))`. Yang dicek `menu.kind` (`'simple'`/`'variant'`/`'paket'`), bukan `menu.id`.

### 3.2 Jalur varian/paket → `handlePickerConfirm` — [usePosData.ts:370-392](../../frontend/src/features/pos/usePosData.ts#L370)

```TypeScript
const handlePickerConfirm = (result: VariantPickResult) => {
  if (!pickerMenu) return
  if (rejectIfMergedAway()) return
  if (rejectIfTablePartiallyPaid()) return
  // Pastikan stok cukup sebelum masuk keranjang (stok sudah mengikuti varian terpilih).
  if (stock.isAtStockLimit(result.stockUsage)) {
    toast.error(`Stok untuk ${pickerMenu.name} tidak cukup`)
    return
  }
  setInputMode(true)
  cart.addItem({
    menuId: result.menuId,
    menuName: pickerMenu.name,
    price: pickerMenu.price,
    unitPrice: result.unitPrice,
    variantId: result.variantId ?? null,
    variantLabel: result.variantLabel ?? null,
    paketChoices: result.paketChoices ?? null,
    preferences: result.preferences ?? null,
    stockUsage: result.stockUsage,
  })
  setPickerMenu(null)
}
```

`result` (`VariantPickResult`) datang dari [VariantPickerModal.tsx](../../frontend/src/components/VariantPickerModal.tsx) setelah user memilih. Stok dicek lagi di sini (`if (stock.isAtStockLimit(result.stockUsage))`).

### 3.3 Masuk cartStore — [cartStore.ts:160-182](../../frontend/src/stores/cartStore.ts#L160)

```TypeScript
addItem: (input) => {
  const items = get().items
  const signature = cartLineSignature(input)
  const index = items.findIndex((item) => cartLineSignature(item) === signature)

  if (index >= 0) {
    // Sudah ada: tambahkan qty ke baris yang cocok.
    const existing = items[index]!
    const addedQty = input.qty ?? 1
    const updatedItem = recomputeSubtotal(existing, existing.qty + addedQty)

    const updatedItems = items.map((item, position) => {
      if (position === index) {
        return updatedItem
      }
      return item
    })
    set({ items: updatedItems })
  } else {
    // Belum ada: bikin baris baru.
    set({ items: [...items, makeCartItem(input)] })
  }
},
```

`cartLineSignature` menggabung baris hanya kalau menu + varian + pilihan paket + preferensi + catatan sama persis. Setelah `set(...)`, isi keranjang otomatis tersimpan ke `localStorage`.

***

## 4. Di dalam keranjang

`updateQty` — [cartStore.ts:185-199](../../frontend/src/stores/cartStore.ts#L185):

```TypeScript
updateQty: (id, qty) => {
  if (qty <= 0) {
    const remainingItems = get().items.filter((item) => item.id !== id)
    set({ items: remainingItems })
    return
  }

  const updatedItems = get().items.map((item) => {
    if (item.id === id) {
      return recomputeSubtotal(item, qty)
    }
    return item
  })
  set({ items: updatedItems })
},
```

`qty <= 0` → baris dihapus. Aksi lain: `removeItem` (hapus), `updateNotes` (catatan) di file yang sama. Saat qty berubah, `reservedStockByMenu` ikut berubah → sisa stok di kartu menu otomatis menyesuaikan (bagian 5).

***

## 5. Menambah ke keranjang TIDAK mengubah stok database

```
klik menu → cart.addItem → cartStore (browser)
                              │
                              ▼
            reservedStockByMenu BERUBAH (cuma di layar)
                              │
                              ▼
            sisa = currentQty − reserved → kartu menu tampil "Sisa berkurang"
                              │
                              ▼
                 DATABASE: currentQty TIDAK berubah sama sekali
```

Yang berubah saat menambah ke keranjang hanya `reserved` di layar. Stok DB belum disentuh — pesanan belum disimpan.

***

## 6. Kapan stok database berubah? (decrement / increment)

Stok asli berubah di server, di dalam `prisma.$transaction` (atomik + row-lock).

### 6.1 DECREMENT — saat pesanan DISIMPAN

Payload yang dikirim — `buildCreatePayload`, [usePosData.ts:401-413](../../frontend/src/features/pos/usePosData.ts#L401):

```TypeScript
items: cart.items.map((cartItem) => ({
  menuId: cartItem.menuId,
  qty: cartItem.qty,
  subOptionsSelected: cartItem.subOptionsSelected ?? undefined,
  notes: cartItem.notes || undefined,
  variantId: cartItem.variantId ?? undefined,
  paketChoices:
    cartItem.paketChoices && Object.keys(cartItem.paketChoices).length > 0
      ? cartItem.paketChoices
      : undefined,
  preferences:
    cartItem.preferences && cartItem.preferences.length > 0 ? cartItem.preferences : undefined,
})),
```

Tidak ada harga/stockUsage — server yang hitung. Server lalu men-decrement, [transactions.service.ts:611-633](../../backend/src/modules/transactions/transactions.service.ts#L611):

```TypeScript
    for (const ded of r.deductions) {
      const decBy = ded.qty * r.input.qty;
      const delta = -decBy;
      const updated = await tx.portionStock.update({
        where: { menuId: ded.menuId },
        data: { currentQty: { decrement: decBy } },
      });
      await assertStockNotNegative(tx, ded.menuId, updated.currentQty, decBy);
      await tx.portionMovement.create({
        data: {
          menuId: ded.menuId,
          delta,
          reason: PortionMovementReason.order,
          // REV 2.8: tautan via FK (bukan lagi teks note); note = konteks manusiawi.
          transactionId,
          transactionItemId: item.id,
          qtyBefore: updated.currentQty - delta,
          qtyAfter: updated.currentQty,
          note: `via "${r.menu.name}"`,
          userId,
        },
      });
    }
```

Stok berkurang di baris `data: { currentQty: { decrement: decBy } }`. `assertStockNotNegative` → kalau hasil < 0, seluruh transaksi rollback (pesanan batal, stok utuh).

### 6.2 INCREMENT — saat stok DIKEMBALIKAN (`reason: 'refundVoid'`)

Contoh void, [transactions.service.ts:1132-1147](../../backend/src/modules/transactions/transactions.service.ts#L1132):

```TypeScript
        const incBy = ded.qty * item.qty;
        const updated = await tx.portionStock.update({
          where: { menuId: ded.menuId },
          data: { currentQty: { increment: incBy } },
        });
        await tx.portionMovement.create({
          data: {
            menuId: ded.menuId,
            delta: incBy,
            reason: PortionMovementReason.refundVoid,
            transactionId,
            transactionItemId: item.id,
            qtyBefore: updated.currentQty - incBy,
            qtyAfter: updated.currentQty,
            note: `void reverse "${item.menu.name}"`,
            userId,
```

Stok kembali di baris `data: { currentQty: { increment: incBy } }`. Increment serupa juga saat: kurangi qty item, hapus item, ubah varian item.

***

## 7. Lingkaran tertutup: layar ikut update

Setelah submit/void/edit sukses — `invalidateAfterOrderChange`, [usePosData.ts:213-220](../../frontend/src/features/pos/usePosData.ts#L213):

```TypeScript
const invalidateAfterOrderChange = () => {
  queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
  queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
  queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all })
  // Penjualan/void mengurangi/mengembalikan stok porsi → halaman Stok (kalau sedang
  // terbuka) ikut disegarkan biar angkanya tidak ketinggalan.
  queryClient.invalidateQueries({ queryKey: queryKeys.portionStocks })
}
```

→ `useStock` refetch `GET /api/menus` → dapat `currentQty` baru → angka "Sisa N" turun.

```
add ke cart → reserved naik → sisa LAYAR turun        (DB belum berubah)
submit      → server decrement DB + tulis PortionMovement
invalidate  → useStock refetch → sisa LAYAR sekarang dari currentQty baru
```

***

## 8. Bersambung: Pembayaran

Setelah pesanan tersimpan (punya `id`), pembayaran lewat `PaymentModal` + `usePaymentFlow`, yang mengambil ulang pesanan dari server (`transactionService.byId`) — bukan dari keranjang. Dibahas di dokumen berikutnya.
