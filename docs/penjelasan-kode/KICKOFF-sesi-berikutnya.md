# 🚀 KICKOFF SESI BERIKUTNYA — Lanjutan POS (useStock sudah selesai)

> Dibuat 2026-06-14. Baca file ini DULU di sesi baru, plus memory `project_pos_controller_refactor` + semua `feedback_*` di memory.
> Branch aktif: **`feat/no-negative-stock`**. Working dir: `c:\Users\ezrak\Documents\Skripsi\Skripsi-POS-Restaurant`.

---

## 0. ATURAN DASAR KERJA (WAJIB — Ezra tegas soal ini)

1. **BASIC only.** Ezra pemula. Tujuan = fitur jadi + tanpa bug + DIA paham. BUKAN canggih. Scope kecil per sesi. Jangan over-engineer. (`feedback_basic_only_no_complexity`)
2. **⛔ JANGAN commit tanpa Ezra bilang "commit" eksplisit.** "lanjut"/"oke" BUKAN izin commit. Ezra MARAH 2026-06-14 karena auto-commit (3 commit di-revert). Tiap selesai 1 langkah: sebutkan file yang diubah, lalu **TUNGGU**. (`feedback_git_basic_no_worktree`)
3. **Git BASIC.** Edit langsung di folder utama, tetap di branch aktif. JANGAN worktree/branch-baru/Workflow/subagent.
4. **Testing beneran.** Jangan klaim "beres" dari tes hijau. Bukti = tes LAMA tetap lulus + **Ezra klik sendiri** di browser. Perilaku baru → tulis tes DULU pakai angka nyata + tunjukin ke Ezra. (`feedback_testing_real_not_tautological`)
5. **Nama panjang + no 1-line.** Nama deskriptif English, loop/if selalu `{ }`, badan multi-baris — termasuk di sketsa kode di chat + callback/arrow. TAPI: selector/pass-through trivial (mis. `(state) => state.items`) → JANGAN dibrace; brace cuma kalau ADA logic. (`feedback_no_short_variable_names`)
6. **`=>` bikin Ezra bingung** (sempat dikira `>=`). Jelasin syntax asing pas muncul. Pakai `function` biasa buat fungsi standalone bila bisa; `=>` di JSX handler nggak terhindari (jelasin: "fungsi singkat", bukan perbandingan).
7. **Diskusi dulu.** Pertanyaan ("gimana/kenapa/apakah") = jawab + opsi + TUNGGU. **Jelasin before/after SEBELUM atau sambil edit** (ini ritme yang Ezra suka sesi ini).
8. **Bahasa:** Indonesia natural + istilah teknis Inggris (jangan dipaksa-terjemah).

---

## 1. APA YANG SUDAH SELESAI (useStock) — ✅ DONE + di-commit Ezra

**Arsitektur yang disepakati (2-tier):**
- **Feature controller**: `features/<x>/use<X>Data.ts` — orkestrasi 1 halaman (cth `features/pos/usePosData.ts`). Semua `useQuery`/`useMutation`/aksi/invalidate ngumpul di sini.
- **Shared connector**: `hooks/use<Thing>.ts` — 1 urusan domain lintas-fitur (cth `hooks/useStock.ts`).
- **View (JSX) DILARANG** `useQuery`/`useMutation`/`useQueryClient` mentah. `cartStore` (Zustand) = state primitive yang boleh dipakai View untuk urusan cart.
- Padanan Laravel: Controller = hook, Service = `services/*` + `lib/stock.ts` (math murni), Blade = JSX.

**`hooks/useStock.ts`** — connector stok tunggal. Baca daftar stok (incl SKU tersembunyi) + cart SEKALI, expose 4 fungsi:
- `remainingForMenu(menuId)` → sisa 1 SKU, **reserved-aware** (dikurangi cart) + **di-clamp ≥ 0** (nggak minus). null = tak di-track.
- `isAtStockLimit(usage)` → true kalau nambah 1 unit lagi nembus stok (buat cap tombol "+" + guard tambah).
- `isMenuSoldOut(menu)` → true kalau menu habis (buat disable kartu MenuGrid).
- `shortageNames(usage)` → daftar NAMA SKU di item yang stoknya KURANG (dipesan keranjang > stok ada, sisa MINUS). Buat nandai baris cart merah.
- `lib/stock.ts` TETAP math murni; useStock cuma nyuapin data.

**Consumer yang sudah dipindah ke useStock:**
- `features/pos/usePosData.ts` — guard tambah pakai `stock.isAtStockLimit`.
- `components/MenuGrid.tsx` — badge sisa (`remainingForMenu`) + disable/urutan (`isMenuSoldOut`).
- `components/CartPanel.tsx` — cap "+" (`isAtStockLimit`) + **baris merah "⚠ Stok habis: <SKU>"** (`shortageNames`). Tetap pakai `useCartStore` buat render cart.
- `components/VariantPickerModal.tsx` — `[N]` di picker varian/paket jadi **reserved-aware**.
- `features/pos/PosPage.tsx` — bersih dari prop stok lama.

**Cleanup kode mati:** dihapus `remainingForMenuId` (+ test-nya), query `stockReferenceMenus` di usePosData, `cartQuantityByMenu`, prop `cartQtyByMenu`.

**`stores/cartStore.ts`** — dirapiin (komentar bahasa biasa + kode padat dibuka jadi multi-baris). Behavior sama (9/9 tes cartStore lulus).

**Verifikasi (semua hijau):** `tsc -b` 0 · `vitest` 59/59 · `eslint` 0 error (2 warning `exhaustive-deps` bawaan lama) · `npm run build` OK. Ezra sudah tes manual di browser (skenario 2-user stok) + commit.

**Spec:** `docs/superpowers/specs/2026-06-14-usestock-connector-design.md`.

---

## 2. CARA VERIFIKASI (perintah)

CWD Bash bisa nyangkut di `frontend/`. Pakai path absolut untuk Read/Grep.
```
cd frontend
npx tsc -b                 # tipe
npx vitest run             # tes (59 tes)
npx eslint <file...>       # lint
npm run build              # build produksi
```
Catatan: diagnostics IDE pas multi-edit sering muncul = **noise intermediate** (kondisi setengah jalan). Yang nentuin = hasil `tsc`.

---

## 3. ⭐ DUA OPSI BUAT SESI BARU — tawarkan ke Ezra, dia pilih

### OPSI A — PAYMENT-RACE (bug nyata, SARAN UTAMA)

**Masalah** (Ezra temuin via tes 2-kasir, Jason + Bryant, meja sama):
- Bryant bayar lunas meja itu. Di layar Jason: pesanan masih keliatan TERBUKA (basi) sampai refresh.
- Jason pencet **Bayar** → PaymentModal kebuka di Tx yang udah lunas → "muncul nota" → bingung, keliatan kayak transaksi baru.
- Jason edit/hapus/+item → backend NOLAK (bener), tapi UI nggak update sampai refresh.

**Akar:** query pesanan (`activeOrders` byTable + `openTakeaways`) di `usePosData` **nggak di-poll** → stale. (Sodaraan: memory `project_stale_cache_payment_bug`.)

**Rencana 3 bagian:**
1. **Auto-refresh pesanan**: tambah `refetchInterval` (~30 dtk) ke query `activeOrders`/`openTakeaways` di `usePosData` (query `openDineInToday` udah punya 30s — tiru). Efek: pesanan lunas otomatis HILANG dari daftar Jason → dia nggak kepencet Bayar/edit pesanan yang udah lunas.
2. **Toast konflik**: pas aksi (bayar/edit/hapus) ditolak backend karena "sudah dibayar/diproses" → toast jelas **"Pesanan ini sudah dibayar/diproses kasir lain"** + invalidate/refetch pesanan saat itu juga.
3. **Modal "sudah dibayar" (IDE EZRA — desain final, WAJIB ikut):** Di PaymentModal, kalau Tx pas dibuka TERNYATA sudah lunas (dibayar orang lain) → tampilkan modal **BEDA & kalem**:
   - Ikon **info biru** (BUKAN centang hijau perayaan).
   - Judul **"Pesanan ini sudah dibayar"**.
   - Detail **"Dibayar oleh {kasir} · {tgl jam} · Tx #{id}"**.
   - Tombol **"Cetak Ulang Struk"** + **"Tutup"** (BUKAN "Selesai" — biar nggak kayak transaksi baru).
   - Nota boleh tampil tapi dilabeli **"STRUK ULANG / SUDAH DIBAYAR"**.
   - Data tersedia: `Tx.payments[]` (tiap payment punya `recordedAt` + kasir `recordedBy`), `Tx.id`.

⚠️ **Bagian 3 nyentuh `components/PaymentModal.tsx`** — komponen PALING RUMIT (merge + split-tender, ~9 hooks). **Langkah pertama yang disepakati: BACA PaymentModal dulu + rancang before/after + tunjukin ke Ezra, BARU edit.** Jangan langsung ngoding. PaymentModal belum ikut pola controller — boleh sekalian dibikin `usePaymentFlow` atau enggak, **diskusi dulu** sama Ezra (jangan diborong).

**Urutan saran:** bagian 1 + 2 dulu (simpel, di usePosData), baru bagian 3 (PaymentModal, hati-hati).

---

### OPSI B — ROLLOUT POLA HOOK ke fitur lain (opsional, buat traceability)

Tujuan: bikin fitur lain gampang di-trace (kayak POS sekarang). **Opsional & bertahap — bukan keharusan.** Fitur lain JALAN NORMAL tanpa pola ini; ini cuma soal kerapian/trace.

**Pola:** tiap halaman/fitur → bikin controller hook `features/<x>/use<X>Data.ts` (kumpulin semua query/mutation/aksi/invalidate); View jadi tipis. Kalau lintas-fitur → shared connector di `hooks/`.

**Surface area (dari audit sesi ini):** ~37 file, ~154 `useQuery`/`useMutation` di luar POS. Yang paling padat:
- `pages/SettlementPage.tsx` (12), `components/PaymentModal.tsx` (9), `components/stock/PortionStockTab.tsx` (8), `pages/UsersPage.tsx` (6), `components/OpenShiftDialog.tsx` (6), `pages/HistoryPage.tsx` / `pages/BillsPage.tsx` / `components/menu/MenuJualTab.tsx` / `components/MenuFormModal.tsx` (5).

**Saran urutan kalau Ezra mau:** mulai dari yang **kecil & bersih** dulu — `UsersPage` (CRUD murni, paling mirip Controller Laravel) atau dashboard kasir. **JANGAN borong banyak sekaligus** (Ezra keteteran pas diusulin semua di awal).

**Contoh yang sudah ada (pola pembanding):** `features/pos/usePosData.ts` (feature controller), `hooks/useStock.ts` (shared connector), `lib/queryKeys.ts` (sumber queryKey terpusat — perluas di sini untuk key baru).

**Connector yang sempat diidentifikasi tapi DITUNDA sesi ini** (kalau lanjut rollout, bisa digarap):
- `useMenuDetail` — VariantPickerModal masih `useQuery(['menu','detail',id])` sendiri (lazy detail menu).
- `useOpenShift` — `OpenShiftDialog` (2 query + 2 mutation, dipakai POS + CashierDashboard + HistoryPage).

---

## 4. GOTCHA / CATATAN

- `lib/queryKeys.ts` udah ada: `menusPos`, `menusStockReference`, `activeShifts`, `cashierDashboard`, `transactions.*` (all/byTable/openTakeaway/openToday). Tambah key baru di sini (anti typo + anti stale-cache).
- Frontend **punya vitest** (59 tes). `stock.test.ts` + `cartStore.test.ts` = math/store murni.
- Working tree sebelumnya numpuk refactor penamaan lintas-sesi — Ezra udah commit "semua".
- Picker dipakai 2 mode: tambah (cart ada isi → reserved-aware) & edit varian pesanan terbuka (cart kosong → praktis absolut). Itu OK.
