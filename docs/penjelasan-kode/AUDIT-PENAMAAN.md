# Audit Penamaan — Variabel Singkat & Loop Tidak Jelas

**Tanggal:** 2026-06-13
**Tujuan:** memetakan seluruh penamaan singkat/kriptik (loop, variabel, *callback*) di codebase supaya bisa dirapikan bertahap jadi nama lengkap + loop eksplisit.
**Prinsip yang dianut:** paham + maintainable > ringkas (lihat memory `feedback_prefer_simple_over_optimized` & `feedback_no_short_variable_names`).

---

## 1. Ringkasan skala

| Pola | Frontend | Backend | Catatan |
|---|---:|---:|---|
| *Arrow callback* param 1 huruf — `(m) =>` | 323 | 89 | mayoritas objek domain, BUKAN event |
| `for (const x of …)` var 1–2 huruf | 38 | (banyak) | `s`/`m`/`v`/`it`/`tx` dominan |
| Deklarasi `const x =` 1–2 huruf | 107 | — | sebagian idiom (`id`/`db`), sebagian kriptik |

Total titik-rename realistis: **±400 lokasi tersebar di ±50 file**. Ini pekerjaan multi-sesi, bukan satu tembakan.

---

## 2. Mana yang WAJIB dirapikan vs boleh tetap (idiom)

### Wajib dirapikan (objek domain dipangkas 1 huruf)
Sebaran huruf di frontend: `m`(77) `s`(59) `o`(44) `v`(42) `r`(36) `c`(29) `g`(22) `b`(22) `t`(14) `p`(8) `d`(4) … — hampir semuanya objek bisnis. Contoh nyata:

| Tulisan | Artinya (tergantung file) | Seharusnya |
|---|---|---|
| `(t) => t.mergedIntoId` | transaction | `(transaction) =>` |
| `(m) => m.isActive` | **method** (di PaymentModal) | `(method) =>` |
| `(m) => ({...})` | **movement** (di PortionStockTab) | `(movement) =>` |
| `(s) => s.isLow` | stock | `(stock) =>` |
| `(b) => b.isActive` | bank | `(bank) =>` |
| `(c) => c.kind` | paket component | `(component) =>` |
| `(v) => v.id` | variant | `(variant) =>` |
| `(j) => j.bank` | join row (tx↔bank) | `(split) =>` / sesuai konteks |
| `for (const tx of …)` | transaction | `for (const transaction of …)` |
| `for (const it of …)` | item | `for (const item of …)` |
| `for (const pm of …)` | paymentMethod | `for (const paymentMethod of …)` |

> **⚠️ Bahaya find-replace global:** huruf `m` = *method* / *movement* / *menu* di tiga file berbeda. Rename HARUS per-file dengan paham konteks. Jangan pernah `sed`/replace-all lintas file untuk ini.

### Boleh tetap (idiom universal — opsional)
- `(e) =>` (63×) — *event handler* (`onClick`, `onChange`). Universal di React. **Rekomendasi: boleh dibiarkan**, atau dilengkapkan jadi `(event) =>` kalau mau 100% konsisten.
- `(i) =>` / `for (let i = 0; …)` — index klasik. Idiom universal.
- `const id`, `const db`, `const tx` (Prisma transaction client `$transaction(async (tx) =>`) — idiom yang konteksnya jelas.

> **Keputusan yang perlu Ezra ambil:** apakah `(e)`/`(i)`/`tx` ikut dilengkapkan, atau dibiarkan sebagai idiom? (Lihat §5.)

---

## 3. Prioritas file (urut dari terparah)

### Frontend — gelombang per file
| Prioritas | File | Perkiraan titik | Domain utama |
|---|---|---:|---|
| 🔴 1 | `components/stock/PortionStockTab.tsx` | ~42 | stock, movement |
| 🔴 2 | `components/PaymentModal.tsx` | ~40 | method, bank, transaction |
| 🔴 3 | `components/menu/MenuJualTab.tsx` | ~36 | menu |
| 🔴 4 | `components/menu/PaketBuilder.tsx` | ~32 | component, choice |
| 🔴 5 | `components/MenuFormModal.tsx` | ~31 | menu, field |
| 🟠 6 | `components/VariantPickerModal.tsx` | ~27 | variant, slot |
| 🟠 7 | `components/menu/VariantBuilder.tsx` | ~25 | variant |
| 🟠 8 | `components/menu/VarianSkuTab.tsx` | ~24 | variant, sku |
| 🟠 9 | `components/payment-methods/PaymentMethodsTab.tsx` | ~16 | method |
| 🟡 10 | `lib/receipt.ts` | ~14 | row, item |
| 🟡 11 | `components/MenuGrid.tsx` | ~11 | menu |
| 🟡 12+ | BanksTab, CombineTableModal, CartPanel, HistoryPage, SettlementPage, POSPage, OpenShiftDialog, dll | 6–8 each | campur |

### Backend — gelombang per file
| Prioritas | File | Domain utama |
|---|---|---|
| 🔴 1 | `modules/transactions/transactions.service.ts` | transaction, item, component, split |
| 🔴 2 | `modules/settlements/settlements.service.ts` | settlement, shift |
| 🔴 3 | `modules/dashboard/dashboard.service.ts` | row, metric, group |
| 🟠 4 | `modules/menus/menus.service.ts` | menu, variant |
| 🟠 5 | `modules/menus/variant-resolver.ts` | variant |
| 🟡 6+ | portion.service, shifts.service, payment-methods.service, *.schema.ts | campur |

> Catatan: `*.schema.ts` (Zod) sering pakai `z` sebagai alias import (`import { z } from 'zod'`) — itu idiom resmi Zod, JANGAN diubah.

---

## 4. Rencana eksekusi bertahap (saran)

Sesuai gaya kerja incremental (satu file per langkah, jelaskan, tunggu review):

1. **Per sesi**, ambil 1–3 file dari urutan prioritas.
2. Untuk tiap file: baca → pahami arti tiap singkatan di konteksnya → rename nama lengkap → loop pakai `{ }`.
3. **Verifikasi tiap file** sebelum lanjut:
   - `npx tsc --noEmit` (frontend & backend) — harus 0 error.
   - `npx vitest run <file test terkait>` — harus hijau.
   - `npm run lint` kalau ada.
4. Commit per gelombang (mis. "refactor(naming): PortionStockTab + PaymentModal") supaya mudah di-review/-revert.

Estimasi kasar: ~50 file ÷ 2–3 file/sesi = **±20 sesi** kalau dikerjakan murni. Bisa lebih cepat kalau digabung dengan pekerjaan lain di file yang sama.

### Progres
- ✅ `frontend/src/lib/stock.ts` (2026-06-13)
- ✅ `frontend/src/components/stock/PortionStockTab.tsx` (2026-06-13) — ~42 titik (qc→queryClient, s→stock, m→movement, dll) + loop/if dikasih `{ }`. Verified: tsc 0, eslint 0, vitest 54/54.
- ✅ **Vertikal POS lengkap (2026-06-13)** — atas permintaan Ezra, kerjakan SEMUA file halaman POS sekaligus:
  - `components/MenuGrid.tsx` (s→state, m→menu/candidate, (a,b)→pasangan, q→query, dll)
  - `components/CartPanel.tsx` + `CartItemRow` (reduce (s,o)→(sum,order), n→candidateTable, c→choice, tx→transaction di Props)
  - `components/VariantPickerModal.tsx` (opt→option, g→group, comp→component, sel→selectionByGroupId/ByComponentId, sub→subPick)
  - `components/PaymentModal.tsx` (terbesar; m→method/movement, t→transaction, s→source, tx/seq prop→transaction/sequence, idx→index, p→preset, stepv→denomination)
  - `stores/cartStore.ts` (sig→signature, idx→index, it→item, c→choice; set/get zustand dipertahankan)
  - `pages/POSPage.tsx` (txId→transactionId, paymentTxId→paymentTransactionId, tx→transaction, ok→confirmed, dll)
  - `components/OpenShiftDialog.tsx` (settingsQ→settingsQuery, t→shiftType, open→activeShift, e→event/error)
  - `components/OverdueShiftGate.tsx` — sudah bersih, tak ada perubahan.
  - Verified akhir: **tsc 0, eslint 0 error, vitest 54/54, build exit 0**.
- ✅ **Vertikal Katalog Menu lengkap (2026-06-13)** — `components/menu/menuTree.ts` (skuLink.ts sudah bersih), `MenuJualTab.tsx`, `PaketBuilder.tsx`, `VariantBuilder.tsx`, `VarianSkuTab.tsx`, `components/MenuFormModal.tsx`, `MenuTargetCombobox.tsx`, `MenuImageUpload.tsx`, `CostHistoryDrawer.tsx`. Pola: `m`→`menu`, `c`→`choice`/`component`/`category`, `o`→`option`, `v`→`variant`/`value`, `g`→`group`, `idx`/`i`→`index`/`position`, `(a,b)`→pasangan, `e`→`event`, `qc`→`queryClient`, `err`→`error`, `mg`→`margin`, `ps`→`portionStock`, `vm`→`variantMenu`, `errs`→`validationErrors`, `errorMsg`→`errorMessage`. Verified: **tsc 0, eslint 0 error, vitest 54/54, build exit 0**. CATATAN TEKNIK: replace_all `m.`→`menu.` rawan bug spasi (`for (const m of `) & tabrakan scope; untuk file padat lebih aman full-rewrite, dan tsc jadi jaring (lapor tiap `m` standalone tersisa).
- ✅ **Vertikal Pages (2026-06-13)** — `SettlementPage`, `HistoryPage`, `BillsPage`, `UsersPage`, `MenuPage`, + owner-dashboard (`PeriodControl`, `StaffTab`, `MenuPerformanceTab`, `TrendTab`, `RingkasanTab`). Pola: `qc`→`queryClient`, `tx`→`transaction`, `b`→`bill`/`bank`, `r`→`row`, `s`→`source`/`settlement`/`selection`, `v`→`value`/`variance`, `m`→`map`/`method`, `(a,b)`→pasangan, `err`/`ok`→`error`/`confirmed`, `d`→`date`, `gran`→`granularity`, `p`→`payment`/`preset`, dll. Verified: tsc 0, eslint 0 error, vitest 54/54, build exit 0.
- ⚠️ **TEKNIK PENTING (dari sesi ini):** `replace_all` `r.`→`row.` rawan kena `error.` (huruf 'r' terakhir + titik → `errorow.`). tsc menangkapnya. Untuk single-letter + `.`, hati-hati kata yang BERAKHIR huruf itu (`error`/`for`/dll). Pola aman lain juga: jangan `for (const x of ` tanpa trailing space (jadi `ofmenus`). Selalu `tsc` setelah replace_all.
- ⏭️ Berikutnya: backend services (`transactions`, `settlements`, `dashboard`, `menus`) + sisa frontend: pages (`OwnerDashboard`, `LaporanPage`, `CashierDashboard`, `WaiterDashboard`, `StockPage`, `TablesPage`, `PaymentMethodsPage`), components (`payment-methods/*`, `shifts/*`, `stock/*`, `ActiveOrdersView`, `ActiveTakeawaysView`, `CombineTableModal`, `ReceiptPreview`, `Layout`), `lib/*`.

---

## 5. Keputusan Ezra (dijawab 2026-06-13)

1. **Cakupan idiom: LENGKAPKAN SEMUA.** `(e)`→`(event)`, `(i)`→`(index)`, `tx`→`transaction` semua dilengkapkan. Tanpa pengecualian. (Satu-satunya yang perlu dikonfirmasi saat tiba di file `*.schema.ts`: alias import Zod `import { z } from 'zod'` — default ikut dilengkapkan `z`→`zod`, tapi tanya dulu karena itu alias library, bukan variabel lokal.)
2. **Urutan: FRONTEND DULU** (file yang paling sering dibaca).
3. **Cara kerja: incremental** 1 file contoh dulu (sudah: PortionStockTab), lanjut bertahap dengan review + verifikasi tiap file.

---

## 6. Aturan untuk ke depan (sudah masuk memory)

> Nama variabel/loop **selalu lengkap & deskriptif (English)**; badan `for`/`if` **selalu pakai `{ }`** walau satu statement. Berlaku untuk kode baru maupun refactor. Idiom universal yang konteksnya jelas boleh dipertahankan, tapi default-nya dilengkapkan; kalau ragu, lengkapkan.

Tersimpan di `feedback_no_short_variable_names`.
