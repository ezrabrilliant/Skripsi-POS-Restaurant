# No-Negative-Stock Enforcement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stok tidak boleh minus. Saat stok target sebuah pesanan tidak cukup, transaksi **ditolak di backend** (sumber kebenaran), dan frontend menampilkan pesan jelas. Berlaku konsisten untuk menu simple, varian, dan paket (karena backend me-resolve target stok aslinya).

**Architecture:**
- **Backend = penegak (authoritative).** Guard "jangan minus" dipasang TEPAT di titik decrement, di dalam `prisma.$transaction`. Memanfaatkan decrement SQL atomik (`currentQty: { decrement }`) yang sudah mengembalikan `currentQty` terbaru: cek `currentQty < 0` → `throw` → seluruh transaksi rollback. Ini otomatis **anti-race** (row-lock InnoDB menserialkan 2 order paralel) dan **agregasi-otomatis** (beberapa item yang makan target sama menumpuk decrement di baris yang sama).
- **Frontend = petunjuk + penampil error (UX).** Toast error sudah hampir gratis (`lib/api.ts` menormalkan pesan backend → `toast.error(err.message)`). Plus helper aturan tunggal `lib/stock.ts` yang dipanggil tiap component (bukan map dilempar dari POSPage).

**Tech Stack:** Backend Express + Prisma (MySQL), Zod. Frontend React + React Query + Zustand + Vitest.

**Ground-truth change:** dari "stok boleh minus" → **"stok TIDAK boleh minus; currentQty 0 = habis/tidak bisa dijual"**. (Hasil debat sidang.)

---

## Catatan ruang lingkup (baca sebelum mulai)

Plan ini **berfase**. **Phase 1 berdiri sendiri** — selesai Phase 1 saja sudah memperbaiki bug "stok bisa minus" dan bisa di-deploy. Phase 2 (UX) dan Phase 3 (docs) menyusul, tidak memblokir Phase 1.

**Strategi test (jujur):** backend belum punya harness test otomatis. Untuk Phase 1 dipakai **smoke script runnable** (`tsx`) yang berdiri sendiri (pola lama project) + **e2e browser manual**. Untuk Phase 2, helper frontend dapat **unit test vitest beneran** (frontend sudah punya vitest). Jangan memaksa membangun harness vitest backend dari nol di plan ini — itu menambah kerumitan tanpa nilai sepadan untuk skala ini.

---

## File Structure

**Backend (Phase 1):**
- Modify: `backend/src/modules/transactions/transactions.service.ts` — tambah helper `assertStockNotNegative` + panggil di 3 titik decrement (`persistItemsAndDecrement`, `updateTransactionItem` qty-up, `changeTransactionItemVariant` apply-new).
- Create: `backend/scripts/smoke-stock-guard.ts` — smoke test runnable (over-order ditolak, exact ok, sold-out ditolak, 2-paralel hanya 1 lolos).

**Frontend (Phase 2):**
- Create: `frontend/src/lib/stock.ts` — helper aturan tunggal (`stockRemaining`, `isSoldOut`).
- Create: `frontend/src/lib/stock.test.ts` — unit test helper.
- Modify: `frontend/src/components/MenuGrid.tsx` — pakai helper (DRY).
- Modify: `frontend/src/components/CartPanel.tsx` — pakai helper (DRY).
- Modify: `frontend/src/pages/POSPage.tsx` — oper `menus` ke `VariantPickerModal` (desktop + edit-varian).
- Modify: `frontend/src/components/VariantPickerModal.tsx` — tampil "Sisa N" per opsi paket-choice + matched variant; disable opsi/confirm yang habis.

**Docs (Phase 3):**
- Modify: `docs/operasional-resto.md` (atau ground-truth setara) — ubah aturan stok.
- Modify: `docs/penjelasan-kode/pos-detail-lengkap.md` — update Bagian 5.7 / aturan stok.

---

## PHASE 1 — Backend enforcement (CRITICAL, shippable sendiri)

### Task 1: Helper guard `assertStockNotNegative`

**Files:**
- Modify: `backend/src/modules/transactions/transactions.service.ts` (dekat blok "Stock resolution", sekitar baris 240; helper ditaruh sebelum `persistItemsAndDecrement`)

- [ ] **Step 1: Tambah helper**

Sisipkan fungsi berikut (di atas `persistItemsAndDecrement`, ~baris 538):

```ts
/// REV 2.x (ground truth BARU): stok TIDAK boleh minus. Dipanggil SETELAH tiap
/// portionStock decrement (yang mengembalikan currentQty terbaru). Aman dari race
/// karena decrement SQL atomik + di dalam $transaction (row-lock InnoDB): order kedua
/// yang barengan melihat nilai ter-decrement order pertama → ditolak. Agregasi otomatis:
/// beberapa decrement berurutan menumpuk di baris yang sama. throw → rollback semua.
async function assertStockNotNegative(
  tx: Prisma.TransactionClient,
  menuId: number,
  currentQtyAfter: number,
  decBy: number,
): Promise<void> {
  if (currentQtyAfter >= 0) return;
  const m = await tx.menu.findUnique({ where: { id: menuId }, select: { name: true } });
  const available = currentQtyAfter + decBy; // stok sebelum decrement item ini
  throw new AppError(
    `Stok "${m?.name ?? `menu #${menuId}`}" tidak cukup. Sisa ${available}, diminta ${decBy}.`,
    400,
  );
}
```

- [ ] **Step 2: Pasang guard di `persistItemsAndDecrement`**

Di loop `for (const ded of r.deductions)`, TEPAT setelah `const updated = await tx.portionStock.update({... decrement: decBy ...})` (sekarang ~baris 577-580), tambahkan SEBELUM `portionMovement.create`:

```ts
      await assertStockNotNegative(tx, ded.menuId, updated.currentQty, decBy);
```

- [ ] **Step 3: Pasang guard di `updateTransactionItem` (cabang qty-naik)**

Di cabang `if (qtyDelta > 0)`, setelah `const updated = await tx.portionStock.update({... decrement: amount ...})` (~baris 1157-1160), sebelum `portionMovement.create`:

```ts
          await assertStockNotNegative(tx, ded.menuId, updated.currentQty, amount);
```

- [ ] **Step 4: Pasang guard di `changeTransactionItemVariant` (apply deduction BARU)**

Di loop `for (const ded of resolvedNew.deductions)`, setelah `const updated = await tx.portionStock.update({... decrement: decBy ...})` (~baris 1275), sebelum `portionMovement.create`:

```ts
      await assertStockNotNegative(tx, ded.menuId, updated.currentQty, decBy);
```

> CATATAN: `addItems` memakai `persistItemsAndDecrement` → otomatis ikut terjaga. Jalur INCREMENT (hapus item, void, qty-turun, reverse-old saat ganti varian) TIDAK disentuh — stok naik, tak mungkin minus.

- [ ] **Step 5: Typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: exit 0, no errors.

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/transactions/transactions.service.ts
git commit -m "feat(stock): tolak order yang bikin stok minus (guard di 3 titik decrement)"
```

---

### Task 2: Smoke test guard (runnable)

**Files:**
- Create: `backend/scripts/smoke-stock-guard.ts`

> Smoke ini berdiri sendiri: bikin shift + menu portion stok kecil, uji 4 skenario, lalu **bersih-bersih** (hapus tx + menu + shift yang dibuat). Pakai prisma langsung + fungsi service.

- [ ] **Step 1: Tulis smoke script**

```ts
// backend/scripts/smoke-stock-guard.ts
// Jalankan: cd backend && npx tsx --env-file=.env scripts/smoke-stock-guard.ts
import { prisma } from '../src/lib/prisma';
import { createTransaction } from '../src/modules/transactions/transactions.service';
import { StockType } from '@prisma/client';

let pass = 0, fail = 0;
function check(name: string, ok: boolean, extra = '') {
  if (ok) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; console.error(`  FAIL ${name} ${extra}`); }
}

async function main() {
  // --- SETUP: kasir + shift aktif + menu portion stok 3 ---
  const cashier = await prisma.user.findFirst({ where: { role: 'cashier', isActive: true } });
  if (!cashier) throw new Error('Butuh minimal 1 kasir aktif di DB');

  // pastikan tidak ada shift aktif lain (single-active guard)
  const existingOpen = await prisma.shift.findMany({ where: { activeMarker: 1 } });
  if (existingOpen.length > 0) throw new Error('Ada shift aktif — tutup dulu sebelum smoke');

  const shift = await prisma.shift.create({
    data: { date: new Date(), type: 'pagi', cashierId: cashier.id, openingCash: 0, activeMarker: 1 },
  });
  const menu = await prisma.menu.create({
    data: { name: `SMOKE Stok ${Date.now()}`, category: 'Smoke', price: 1000, stockType: StockType.portion, kind: 'simple' },
  });
  await prisma.portionStock.create({ data: { menuId: menu.id, currentQty: 3, minStock: 0 } });

  const createdTxIds: number[] = [];
  const order = (qty: number) =>
    createTransaction(cashier.id, { orderType: 'takeaway', items: [{ menuId: menu.id, qty }] });

  try {
    // 1. over-order (4 > 3) → ditolak
    try { await order(4); check('over-order ditolak', false, '(harusnya throw)'); }
    catch (e: any) { check('over-order ditolak', /tidak cukup/i.test(e.message), e.message); }

    // 2. exact (3) → ok, stok jadi 0
    const tx = await order(3); createdTxIds.push(tx.id);
    const s1 = await prisma.portionStock.findUnique({ where: { menuId: menu.id } });
    check('exact-order ok, stok 0', s1?.currentQty === 0, `currentQty=${s1?.currentQty}`);

    // 3. sold-out (stok 0, pesan 1) → ditolak
    try { await order(1); check('sold-out ditolak', false, '(harusnya throw)'); }
    catch (e: any) { check('sold-out ditolak', /tidak cukup/i.test(e.message), e.message); }

    // 4. reset stok ke 3, dua order paralel @2 → hanya satu lolos (sisa 3 < 4)
    await prisma.portionStock.update({ where: { menuId: menu.id }, data: { currentQty: 3 } });
    const results = await Promise.allSettled([order(2), order(2)]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const rej = results.filter((r) => r.status === 'rejected');
    ok.forEach((r: any) => createdTxIds.push(r.value.id));
    check('2-paralel: tepat 1 lolos', ok.length === 1 && rej.length === 1,
      `ok=${ok.length} rej=${rej.length}`);
    const s2 = await prisma.portionStock.findUnique({ where: { menuId: menu.id } });
    check('2-paralel: stok tidak minus', (s2?.currentQty ?? -1) >= 0, `currentQty=${s2?.currentQty}`);
  } finally {
    // --- CLEANUP ---
    for (const id of createdTxIds) {
      await prisma.transactionItem.deleteMany({ where: { transactionId: id } });
      await prisma.portionMovement.deleteMany({ where: { transactionId: id } });
      await prisma.transaction.delete({ where: { id } }).catch(() => {});
    }
    await prisma.portionMovement.deleteMany({ where: { menuId: menu.id } });
    await prisma.portionStock.deleteMany({ where: { menuId: menu.id } });
    await prisma.transactionItem.deleteMany({ where: { menuId: menu.id } });
    await prisma.menu.delete({ where: { id: menu.id } }).catch(() => {});
    await prisma.shift.delete({ where: { id: shift.id } }).catch(() => {});
  }

  console.log(`\n  ${pass} passed, ${fail} failed`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
```

- [ ] **Step 2: Jalankan smoke (di DB dev yang tidak ada shift aktif)**

Run: `cd backend && npx tsx --env-file=.env scripts/smoke-stock-guard.ts`
Expected: `5 passed, 0 failed`, exit 0.

> Kalau gagal di setup ("ada shift aktif"), tutup shift dev dulu atau jalankan di `.env.test`. Verifikasi import path `../src/lib/prisma` & nama field `prisma.portionStock`/`activeMarker` sesuai schema sebagai langkah pertama.

- [ ] **Step 3: Commit**

```bash
git add backend/scripts/smoke-stock-guard.ts
git commit -m "test(stock): smoke guard stok-tidak-minus (over/exact/sold-out/paralel)"
```

---

### Task 3: Verifikasi e2e manual (backend live)

- [ ] Jalankan backend + frontend dev, buka `/pos`, buat menu portion stok kecil (mis. 2).
- [ ] Pesan qty 3 → submit → **muncul toast** "Stok ... tidak cukup. Sisa 2, diminta 3." dan transaksi TIDAK tersimpan.
- [ ] Pesan via **paket** yang komponennya menu stok-2 → tetap ditolak (bukti resolusi paket bekerja).
- [ ] Pesan qty 2 → sukses, stok jadi 0; pesan lagi 1 → ditolak.

---

## PHASE 2 — Frontend UX (helper + picker stok)

### Task 4: Helper aturan stok `lib/stock.ts` + unit test

**Files:**
- Create: `frontend/src/lib/stock.ts`
- Create: `frontend/src/lib/stock.test.ts`

- [ ] **Step 1: Tulis test dulu (TDD)**

```ts
// frontend/src/lib/stock.test.ts
import { describe, it, expect } from 'vitest'
import { stockRemaining, isSoldOut } from './stock'
import type { Menu } from '@/types'

const base = (over: Partial<Menu>): Menu => ({
  id: 1, name: 'X', category: 'C', price: 0, stockType: 'nonStock', kind: 'simple',
  posVisible: true, minStock: null, imageUrl: null, subOptions: null, isActive: true,
  createdAt: '', updatedAt: '', portionStock: null, ...over,
} as Menu)

describe('stockRemaining', () => {
  it('null untuk menu tak di-track (nonStock)', () => {
    expect(stockRemaining(base({ stockType: 'nonStock' }))).toBeNull()
  })
  it('currentQty untuk portion', () => {
    expect(stockRemaining(base({ stockType: 'portion', portionStock: { currentQty: 5 } as any }))).toBe(5)
  })
  it('dikurangi reserved (qty di cart)', () => {
    expect(stockRemaining(base({ stockType: 'portion', portionStock: { currentQty: 5 } as any }), 2)).toBe(3)
  })
})

describe('isSoldOut', () => {
  it('false untuk menu tak di-track', () => {
    expect(isSoldOut(base({ stockType: 'nonStock' }))).toBe(false)
  })
  it('true saat sisa 0', () => {
    expect(isSoldOut(base({ stockType: 'portion', portionStock: { currentQty: 2 } as any }), 2)).toBe(true)
  })
  it('false saat masih ada', () => {
    expect(isSoldOut(base({ stockType: 'portion', portionStock: { currentQty: 2 } as any }), 1)).toBe(false)
  })
})
```

- [ ] **Step 2: Jalankan, pastikan GAGAL**

Run: `cd frontend && npx vitest run src/lib/stock.test.ts`
Expected: FAIL ("Cannot find module './stock'").

- [ ] **Step 3: Implement helper**

```ts
// frontend/src/lib/stock.ts
// Aturan stok TUNGGAL untuk UI. Dipanggil tiap component (bukan map dilempar dari POSPage).
// Penegak sebenarnya = backend; ini cuma petunjuk UX.
import type { Menu } from '@/types'

/** Sisa stok porsi setelah dikurangi `reserved` (qty yang sudah di cart). null = tidak di-track. */
export function stockRemaining(menu: Menu, reserved = 0): number | null {
  if (menu.stockType !== 'portion' || !menu.portionStock) return null
  return menu.portionStock.currentQty - reserved
}

/** true kalau menu di-track DAN sisa <= 0. Menu tak di-track selalu false. */
export function isSoldOut(menu: Menu, reserved = 0): boolean {
  const r = stockRemaining(menu, reserved)
  return r !== null && r <= 0
}
```

- [ ] **Step 4: Jalankan, pastikan LULUS**

Run: `cd frontend && npx vitest run src/lib/stock.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/stock.ts frontend/src/lib/stock.test.ts
git commit -m "feat(stock): helper aturan stok tunggal (lib/stock) + unit test"
```

---

### Task 5: MenuGrid & CartPanel pakai helper (DRY)

**Files:**
- Modify: `frontend/src/components/MenuGrid.tsx`
- Modify: `frontend/src/components/CartPanel.tsx`

- [ ] **Step 1: MenuGrid pakai helper**

Import: `import { stockRemaining, isSoldOut } from '@/lib/stock'`.
Ganti perhitungan inline (saat ini ~baris 127-137):
```ts
              const remaining = stockRemaining(menu, cartQtyByMenu?.[menu.id] ?? 0)
              const badge = stockBadge(menu, remaining ?? 0)
              const kindBadge = menu.kind === 'paket' ? 'Paket' : menu.kind === 'variant' ? 'Varian' : null
              const isOutOfStock = isSoldOut(menu, cartQtyByMenu?.[menu.id] ?? 0)
```
(`stockBadge` tetap; ia sudah cek `stockType !== 'portion'` → null untuk non-portion.)

- [ ] **Step 2: CartPanel pakai helper**

Import: `import { stockRemaining } from '@/lib/stock'`.
Ganti (saat ini ~baris 278-281):
```ts
            const menu = menus?.find((m) => m.id === it.menuId)
            const stock = menu ? stockRemaining(menu) : undefined
            const atStockLimit = stock != null && it.qty >= stock
```

- [ ] **Step 3: Typecheck + test + build**

Run: `cd frontend && npx tsc -b && npm test`
Expected: tsc exit 0, vitest semua hijau.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/MenuGrid.tsx frontend/src/components/CartPanel.tsx
git commit -m "refactor(stock): MenuGrid & CartPanel pakai helper lib/stock (DRY)"
```

---

### Task 6: VariantPickerModal tampil sisa stok

**Files:**
- Modify: `frontend/src/pages/POSPage.tsx` — oper `menus` ke kedua `VariantPickerModal` (picker baru + edit-varian).
- Modify: `frontend/src/components/VariantPickerModal.tsx` — terima `menus`, tampil "Sisa N".

- [ ] **Step 1: POSPage oper `menus`**

Pada kedua render `<VariantPickerModal ...>` (picker baru ~baris 588 & edit-varian ~baris 597), tambahkan prop `menus={menus}`.

- [ ] **Step 2: VariantPickerModal terima prop**

Tambah `menus?: Menu[]` ke `Props`, teruskan ke `VariantPicker` & `PaketPicker`.

- [ ] **Step 3: Paket-choice — "Sisa N" per opsi + disable habis**

Di `PaketPicker`, untuk tiap opsi `OptionGrid` slot choice, hitung sisa stok target via helper:
```ts
import { stockRemaining } from '@/lib/stock'
// per opsi: targetMenuId = opt.targetMenuId
const target = menus?.find((m) => m.id === opt.targetMenuId)
const sisa = target ? stockRemaining(target) : null   // null = tak di-track
// label: sisa != null ? `${opt.label} (Sisa ${sisa})` : opt.label
// disabled: sisa != null && sisa <= 0
```

- [ ] **Step 4: Variant combo — sisa setelah match + disable confirm**

Di `VariantPicker`, setelah `matchedVariant` ketemu, cari stok target varian:
```ts
const target = matchedVariant?.stockTargetMenuId != null
  ? menus?.find((m) => m.id === matchedVariant.stockTargetMenuId) : undefined
const sisa = target ? stockRemaining(target) : null
// tampil "Sisa N" di samping harga; canConfirm = ... && (sisa == null || sisa > 0)
```

- [ ] **Step 5: Typecheck + build**

Run: `cd frontend && npx tsc -b && npm run build`
Expected: exit 0.

- [ ] **Step 6: e2e manual** — buka picker Paket C / ubah varian → tiap opsi/varian dengan stok tampil "Sisa N"; yang 0 di-disable; non-stok tanpa label.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/pages/POSPage.tsx frontend/src/components/VariantPickerModal.tsx
git commit -m "feat(stock): tampil sisa stok di picker paket/varian + disable yang habis"
```

---

## PHASE 3 — Docs / ground truth

### Task 7: Update aturan stok

- [ ] **Step 1:** `docs/operasional-resto.md` (cari bagian model stok) — ubah "boleh minus" → **"stok tidak boleh minus; currentQty 0 = habis, tidak bisa dijual; ditegakkan di backend (atomik, anti-race), frontend hanya petunjuk."**
- [ ] **Step 2:** `docs/penjelasan-kode/pos-detail-lengkap.md` — update Bagian 5.7 + tabel aturan: cap stok kini ditegakkan backend (semua jenis menu via target), bukan lagi cap UI simple-only.
- [ ] **Step 3: Commit**

```bash
git add docs/
git commit -m "docs(stock): ground truth jadi 'stok tidak boleh minus'"
```

---

## Self-Review checklist

- ✅ **Spec coverage:** backend enforce (Task 1) + race (Task 2 step parallel) + toast (gratis via api.ts, diverifikasi Task 3) + helper per-component (Task 4-5) + picker stok (Task 6) + ground truth (Task 7).
- ✅ **Type consistency:** `stockRemaining(menu, reserved)` & `isSoldOut(menu, reserved)` dipakai konsisten di Task 4/5/6.
- ⚠️ **Yang perlu dikonfirmasi saat eksekusi (bukan placeholder, tapi asumsi yang diverifikasi step-1):**
  - Import path `../src/lib/prisma` di smoke (cek lokasi prisma client asli).
  - `resolveStockTargets` hanya menghasilkan deduction untuk menu yang punya `portionStock` (kalau tidak, `portionStock.update` akan throw "record not found" — perlu guard `findUnique` dulu). **Verifikasi di Task 1 step 1.**
  - Apakah `linked` stockType ikut di-deduct (kalau ya, guard tetap berlaku karena targetnya tetap baris portionStock).

---

## Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| Order kemarin yang sudah terlanjur minus (data lama) | Guard hanya menolak decrement BARU; data minus existing tidak diutak-atik. Opsional: skrip audit `currentQty < 0` (di luar scope). |
| Smoke butuh shift aktif & kasir | Script setup+cleanup sendiri; gagal-aman kalau ada shift aktif (minta tutup dulu). |
| Picker stok terlihat beda dgn realita (data snapshot) | Hanya petunjuk; backend tetap penjaga. Tidak fatal. |
| `portionStock.update` throw kalau target tak punya baris | Verifikasi di Task 1; bila perlu, ganti ke pola "findUnique→cek→update" atau pastikan resolver hanya emit target ber-portionStock. |
