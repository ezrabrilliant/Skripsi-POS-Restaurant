# 🗄️ Query Database per Halaman

> Daftar query SQL (gaya phpMyAdmin) di balik tiap halaman, supaya jelas tiap data di layar
> diambil/disimpan dari tabel apa.
>
> **Catatan penting:**
> - Nama kolom = **asli di database (snake_case)**: `table_number`, `order_type`,
>   `merged_into_id`, `created_by_id`, `menu_id`, `recorded_by_id`, `cash_received`, dll.
> - Nilai enum juga asli: `order_type = 'dine_in'` (bukan `dineIn`), `status = 'open'/'paid'/'void'`.
> - Prisma `include` = **beberapa query kecil per relasi**, bukan satu JOIN raksasa — di sini
>   ditulis terpisah biar tiap query bisa langsung di-run.
> - Di file kode hanya disisakan query inti yang sering dipakai; **detail lengkapnya di sini**.

---

## PosPage (/pos) — `frontend/src/features/pos/PosPage.tsx`

Controller datanya: `usePosData.ts` + `usePaymentFlow.ts`.

### 1. ShiftGate — cek shift kasir yang sedang aktif
`shifts.service.ts → getActiveShifts`

```sql
SELECT s.id, s.type, s.date, s.cashier_id, s.opening_cash, u.name AS cashier_name
FROM shifts s
JOIN users u ON u.id = s.cashier_id
WHERE s.active_marker = 1            -- penanda "shift sedang dibuka" (maks 1 baris)
ORDER BY s.created_at DESC;
```

### 2. OpenShiftDialog — buka kasir
`shifts.service.ts → openShift`

```sql
INSERT INTO shifts (date, type, cashier_id, opening_cash, active_marker, created_at)
VALUES (CURDATE(), 'pagi', :cashier_id, :opening_cash, 1, NOW());
```

### 3. MenuGrid — daftar menu di grid kasir
`menus.service.ts → listMenus`

Query inti (yang tampil: nama, kategori, harga, stok):
```sql
SELECT m.id, m.name, m.category, m.price, m.stock_type, ps.current_qty, ps.min_stock
FROM menus m
LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
WHERE m.is_active = 1 AND m.pos_visible = 1
ORDER BY m.category ASC, m.name ASC;
```

Angka "terlaris" (dipakai untuk urutan), dihitung terpisah dari pesanan yang sudah dibayar:
```sql
SELECT ti.menu_id, SUM(ti.qty) AS terjual
FROM transaction_items ti
JOIN transactions t ON t.id = ti.transaction_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL
GROUP BY ti.menu_id;
```

Versi gabungan (grid + sortir terlaris di atas, lalu kategori, lalu nama):
```sql
SELECT m.id, m.name, m.category, m.price, m.stock_type, ps.current_qty, ps.min_stock,
       COALESCE(sold.terjual, 0) AS terjual
FROM menus m
LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
LEFT JOIN (
  SELECT ti.menu_id, SUM(ti.qty) AS terjual
  FROM transaction_items ti
  JOIN transactions t ON t.id = ti.transaction_id
  WHERE t.status = 'paid' AND t.merged_into_id IS NULL
  GROUP BY ti.menu_id
) sold ON sold.menu_id = m.id
WHERE m.is_active = 1 AND m.pos_visible = 1
ORDER BY terjual DESC, m.category ASC, m.name ASC;
```

> Varian/paket menu ikut dimuat untuk jendela picker (query terpisah per menu), bukan untuk grid.

### 4. CartPanel — panel pesanan (tampil + tombol aksi)
`transactions.service.ts → listByTable, list, createTransaction, updateTransactionItem, deleteTransactionItem, unmergeBill`

#### Menampilkan pesanan
```sql
-- 1) pesanan berjalan di meja terpilih:
SELECT * FROM transactions WHERE table_number = :meja AND status = 'open';

-- itemnya (+ nama menu):
SELECT ti.*, m.name AS menu_name
FROM transaction_items ti
JOIN menus m ON m.id = ti.menu_id
WHERE ti.transaction_id IN (SELECT id FROM transactions WHERE table_number = :meja AND status = 'open');

-- pembayarannya (kalau sudah dicicil):
SELECT * FROM transaction_payments
WHERE transaction_id IN (SELECT id FROM transactions WHERE table_number = :meja AND status = 'open');

-- 2) pesanan bungkus yang masih terbuka:
SELECT * FROM transactions WHERE status = 'open' AND order_type = 'takeaway';

-- 3) semua meja terbuka hari ini (untuk warna kotak meja):
SELECT * FROM transactions WHERE status = 'open' AND order_type = 'dine_in' AND DATE(created_at) = CURDATE();
```

#### Tombol "Submit Pesanan" → buat pesanan baru
```sql
INSERT INTO transactions (shift_id, order_type, table_number, created_by_id, status, subtotal, discount_amount, tax_amount, total)
VALUES (:shift_id, :order_type, :meja, :user_id, 'open', 0, 0, 0, 0);

-- tiap item yang dipesan:
INSERT INTO transaction_items (transaction_id, menu_id, qty, unit_price, subtotal, variant_id, notes)
VALUES (:tx_id, :menu_id, :qty, :harga, :harga * :qty, :variant_id, :notes);

-- kurangi stok porsi tiap item + catat audit:
UPDATE portion_stocks SET current_qty = current_qty - :qty WHERE menu_id = :menu_id;
INSERT INTO portion_movements (menu_id, delta, reason, transaction_id, transaction_item_id, qty_before, qty_after, note, user_id)
VALUES (:menu_id, -:qty, 'order', :tx_id, :item_id, :before, :after, '...', :user_id);

-- hitung ulang subtotal pesanan:
UPDATE transactions SET subtotal = (SELECT SUM(subtotal) FROM transaction_items WHERE transaction_id = :tx_id) WHERE id = :tx_id;
```

#### Tombol +/- jumlah item (qty berubah)
```sql
UPDATE transaction_items SET qty = :qty_baru, subtotal = :harga * :qty_baru WHERE id = :item_id;

-- qty NAIK → stok dikurangi (reason 'order'); qty TURUN → stok dikembalikan (reason 'refund_void'):
UPDATE portion_stocks SET current_qty = current_qty - :selisih WHERE menu_id = :menu_id;   -- ( + :selisih kalau turun )
INSERT INTO portion_movements (menu_id, delta, reason, transaction_id, transaction_item_id, qty_before, qty_after, note, user_id) VALUES (...);

UPDATE transactions SET subtotal = (SELECT SUM(subtotal) FROM transaction_items WHERE transaction_id = :tx_id) WHERE id = :tx_id;
```

#### Ubah catatan item (notes saja, stok TIDAK berubah)
```sql
UPDATE transaction_items SET notes = :catatan WHERE id = :item_id;
```

#### Tombol hapus item
```sql
DELETE FROM transaction_items WHERE id = :item_id;

-- stok dikembalikan + audit:
UPDATE portion_stocks SET current_qty = current_qty + :qty WHERE menu_id = :menu_id;
INSERT INTO portion_movements (menu_id, delta, reason, transaction_id, qty_before, qty_after, note, user_id)
VALUES (:menu_id, :qty, 'refund_void', :tx_id, :before, :after, '...', :user_id);

-- kalau item HABIS semua → pesanan otomatis dibatalkan:
UPDATE transactions SET status = 'void', voided_at = NOW(), subtotal = 0, total = 0 WHERE id = :tx_id;
-- kalau masih ada item → cukup hitung ulang subtotal.
```

#### Tombol lepas gabungan meja
```sql
UPDATE transactions SET merged_into_id = NULL WHERE id = :sumber;
```

### 5. PaymentModal — pembayaran
`usePaymentFlow → transactions.service.ts → getTransactionById, addPayment, mergeBills`

```sql
-- pesanan yang dibayar:
SELECT * FROM transactions WHERE id = :txId;

-- itemnya (+ nama menu):
SELECT ti.*, m.name AS menu_name
FROM transaction_items ti
JOIN menus m ON m.id = ti.menu_id
WHERE ti.transaction_id = :txId;

-- pembayarannya (+ pencatat):
SELECT tp.*, u.name AS recorded_by
FROM transaction_payments tp
JOIN users u ON u.id = tp.recorded_by_id
WHERE tp.transaction_id = :txId;

-- pilihan metode bayar aktif:
SELECT * FROM payment_methods WHERE is_active = 1 ORDER BY display_order;

-- saat konfirmasi bayar (bisa >1 baris untuk split tender):
INSERT INTO transaction_payments (transaction_id, method, bank, amount, cash_received, recorded_by_id, recorded_at)
VALUES (:txId, :method, :bank, :amount, :cash_received, :user_id, NOW());

-- gabung meja:
UPDATE transactions SET merged_into_id = :induk WHERE id = :sumber;
```

---

## SettlementPage (/settlement) — `frontend/src/pages/SettlementPage.tsx`

Halaman "Tutup Kasir". Datanya di-fetch langsung di file (bukan hook terpisah).

### 1. Daftar riwayat setoran (tampilan utama)
`settlements.service.ts → listSettlements`

```sql
SELECT s.*, c.name AS cashier_name, r.name AS reviewer_name
FROM settlements s
JOIN users c ON c.id = s.cashier_id            -- kasir penutup
LEFT JOIN users r ON r.id = s.reviewer_id       -- owner yang review (boleh NULL)
-- filter opsional: WHERE s.date = :tgl  /  s.status = :status  /  s.cashier_id = :id
ORDER BY s.date DESC, s.submitted_at DESC;

-- rincian uang fisik (counted) vs sistem (system) per metode bayar, untuk hitung selisih:
SELECT * FROM settlement_method_counts WHERE settlement_id = :id;
```

> Selisih (variance) = Σ (counted − system) dari `settlement_method_counts`. "Total disetor" = Σ counted.

Rincian per bank (muncul di detail yang di-expand) dihitung **runtime** dari pembayaran hari itu (tidak disimpan):
```sql
SELECT method, bank, SUM(amount) AS total
FROM transaction_payments tp
JOIN transactions t ON t.id = tp.transaction_id
JOIN shifts sh ON sh.id = t.shift_id
WHERE sh.date = :tanggal
GROUP BY method, bank;
```

### 2. CloseKasirModal — tutup kasir (buat setoran)
`settlements.service.ts → createSettlement` (shift ditutup lebih dulu lewat `shifts.service → closeShift`)

```sql
-- (a) tutup shift hari itu:
UPDATE shifts SET closed_at = NOW(), active_marker = NULL WHERE date = :tanggal AND closed_at IS NULL;

-- (b) "system" per metode = total penjualan hari itu, dari pembayaran:
SELECT method, SUM(amount) AS total
FROM transaction_payments tp
JOIN transactions t ON t.id = tp.transaction_id
JOIN shifts sh ON sh.id = t.shift_id
WHERE sh.date = :tanggal
GROUP BY method;

-- (c) buat setoran + rincian per metode (counted = hitung fisik kasir, system = dari penjualan):
INSERT INTO settlements (shift_id, date, cashier_id, status, submitted_at)
VALUES (:shift_penutup, :tanggal, :cashier_id, 'submitted', NOW());
INSERT INTO settlement_method_counts (settlement_id, payment_method_code, counted, system)
VALUES (:settlement_id, :code, :counted, :system);   -- satu baris per metode
```

### 3. ReviewSettlementModal — owner menandai "direview"
`settlements.service.ts → reviewSettlement`

```sql
UPDATE settlements
SET status = 'reviewed', reviewer_id = :owner_id, reviewed_at = NOW()
WHERE id = :id;
```

### 4. EditSettlementModal — owner mengoreksi hitungan fisik
`settlements.service.ts → updateSettlementCounts`

```sql
-- ubah counted per metode (system dari penjualan tetap):
UPDATE settlement_method_counts SET counted = :counted
WHERE settlement_id = :id AND payment_method_code = :code;

-- sekaligus tandai sudah direview:
UPDATE settlements SET status = 'reviewed', reviewer_id = :owner_id, reviewed_at = NOW() WHERE id = :id;
```

---

## StockPage (/stock) — `frontend/src/pages/StockPage.tsx` (+ `features/stock/useStockData.ts`)

Halaman tipis; semua query & aksi ada di controller `useStockData`.

### 1. Daftar stok porsi (tabel utama)
`portion.service.ts → listPortionStocks`

```sql
SELECT m.id, m.name, m.category, m.stock_type, ps.current_qty, ps.min_stock,
       ps.opening_qty_today, ps.opening_qty_date
FROM menus m
LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
ORDER BY m.category ASC, m.name ASC;

-- kolom "Terakhir di-stok" = waktu movement MANUAL terbaru per menu:
SELECT menu_id, MAX(created_at) AS last_stocked
FROM portion_movements
WHERE reason IN ('restock_morning', 'restock_emergency', 'manual_adjust')
GROUP BY menu_id;
```

> "rendah" (kuning) = `current_qty < min_stock`. Habis (merah) = `current_qty <= 0`.

### 2. Riwayat pergerakan per item (drawer)
`portion.service.ts → getPortionStockDetail`

```sql
SELECT * FROM portion_stocks WHERE menu_id = :id;

-- riwayat pergerakan stok (+ nama pencatat):
SELECT pm.*, u.name AS user_name
FROM portion_movements pm
JOIN users u ON u.id = pm.user_id
WHERE pm.menu_id = :id
ORDER BY pm.created_at DESC
LIMIT :n;
```

### 3. Restock pagi
`portion.service.ts → restockMorning` (per item, dalam 1 transaksi)

```sql
UPDATE portion_stocks SET current_qty = current_qty + :qty WHERE menu_id = :id;
INSERT INTO portion_movements (menu_id, delta, reason, qty_before, qty_after, note, user_id)
VALUES (:id, :qty, 'restock_morning', :before, :after, '...', :user_id);
```

### 4. Barang masuk (restock darurat tengah hari)
`portion.service.ts → emergencyIn`

```sql
UPDATE portion_stocks SET current_qty = current_qty + :qty WHERE menu_id = :id;
INSERT INTO portion_movements (menu_id, delta, reason, qty_before, qty_after, note, user_id)
VALUES (:id, :qty, 'restock_emergency', :before, :after, '...', :user_id);
```

### 5. Opname (cocokkan dengan hitungan fisik)
`portion.service.ts → opname` (hanya item yang selisihnya ≠ 0 yang dicatat)

```sql
UPDATE portion_stocks SET current_qty = :qty_fisik WHERE menu_id = :id;
INSERT INTO portion_movements (menu_id, delta, reason, qty_before, qty_after, note, user_id)
VALUES (:id, :qty_fisik - :sistem, 'manual_adjust', :sistem, :qty_fisik, 'Opname: ...', :user_id);
```

### 6. Tandai habis
`portion.service.ts → markHabis` (set 0; idempotent kalau sudah 0)

```sql
UPDATE portion_stocks SET current_qty = 0 WHERE menu_id = :id;
INSERT INTO portion_movements (menu_id, delta, reason, qty_before, qty_after, note, user_id)
VALUES (:id, -:before, 'manual_adjust', :before, 0, 'Tandai habis', :user_id);
```

---

## HistoryPage (/history) — `frontend/src/pages/HistoryPage.tsx` (+ `features/history/useHistoryData.ts`)

### 1. Daftar transaksi (tampilan utama)
`transactions.service.ts → listTransactions`

```sql
SELECT t.*, u.name AS created_by_name, c.name AS shift_cashier_name
FROM transactions t
JOIN users u ON u.id = t.created_by_id            -- yang input order
JOIN shifts sh ON sh.id = t.shift_id
JOIN users c ON c.id = sh.cashier_id              -- kasir pemilik shift
WHERE t.created_at >= :from AND t.created_at < :to_plus_1hari
  AND t.status = :status          -- opsional
  AND t.order_type = :order_type  -- opsional
ORDER BY t.created_at DESC;

-- item (+ nama menu) & pembayaran (+ pencatat) tiap transaksi:
SELECT ti.*, m.name AS menu_name FROM transaction_items ti JOIN menus m ON m.id = ti.menu_id WHERE ti.transaction_id = :id;
SELECT tp.*, u.name AS recorded_by FROM transaction_payments tp JOIN users u ON u.id = tp.recorded_by_id WHERE tp.transaction_id = :id;
```

> "Gabungan dari #N" dihitung dari daftar yang sama (transaksi yang `merged_into_id`-nya = id ini), bukan query terpisah.

### 2. Master metode bayar (untuk menerjemahkan kode → label)
`paymentMethod.service.ts → list`

```sql
SELECT * FROM payment_methods WHERE is_active = 1 ORDER BY display_order;
```

### 3. Batalkan transaksi (void)
`transactions.service.ts → voidTransaction` (ditolak kalau business day-nya sudah di-settle)

```sql
UPDATE transactions SET status = 'void', voided_at = NOW() WHERE id = :id;

-- stok tiap item dikembalikan + audit:
UPDATE portion_stocks SET current_qty = current_qty + :qty WHERE menu_id = :menu_id;
INSERT INTO portion_movements (menu_id, delta, reason, transaction_id, transaction_item_id, qty_before, qty_after, note, user_id)
VALUES (:menu_id, :qty, 'refund_void', :id, :item_id, :before, :after, '...', :user_id);
```

### 4. Bayar lewat Riwayat
→ membuka PaymentModal (komponen sama dengan POS — lihat bagian **PosPage › PaymentModal**).

---

## UsersPage (/users) — `frontend/src/pages/UsersPage.tsx` (+ `features/users/useUsersData.ts`)

Owner-only. Hapus = **soft delete** (`is_active = 0`) supaya audit historis utuh.

### 1. Daftar user
`users.service.ts → listUsers`
```sql
SELECT id, name, role, is_active FROM users ORDER BY role ASC, name ASC;
-- kolom `pin` TIDAK ikut dikirim ke frontend.
```

### 2. Tambah user
`users.service.ts → createUser`
```sql
INSERT INTO users (name, pin, role, is_active) VALUES (:nama, :pin, :role, 1);
```

### 3. Edit user
`users.service.ts → updateUser`
```sql
UPDATE users SET name = :nama, role = :role, is_active = :aktif [, pin = :pin] WHERE id = :id;
```

### 4. Nonaktifkan user (soft delete)
`users.service.ts → deactivateUser`
```sql
UPDATE users SET is_active = 0 WHERE id = :id;
```

---

## BillsPage (/bills) — `frontend/src/pages/BillsPage.tsx` (+ `features/bills/useBillsData.ts`, `useBillForm.ts`)

Owner-only. Tagihan operasional bulanan; **hard-delete** aman (tak ada FK turunan).

### 1. Daftar tagihan (per bulan)
`bills.service.ts → listBills`
```sql
SELECT b.*, u.name AS user_name
FROM bills b
JOIN users u ON u.id = b.user_id
WHERE b.month = :bulan          -- 'YYYY-MM'
ORDER BY b.month DESC, b.category ASC;
```

### 2. Tambah tagihan
`bills.service.ts → createBill`
```sql
INSERT INTO bills (month, category, amount, note, user_id) VALUES (:bulan, :kategori, :jumlah, :catatan, :user_id);
```

### 3. Edit tagihan
`bills.service.ts → updateBill`
```sql
UPDATE bills SET month = :bulan, category = :kategori, amount = :jumlah, note = :catatan WHERE id = :id;
```

### 4. Hapus tagihan (hard delete)
`bills.service.ts → deleteBill`
```sql
DELETE FROM bills WHERE id = :id;
```

---

## MenuPage (/menu) — `frontend/src/pages/MenuPage.tsx`

Owner-only. Katalog menu, 2 tab (Menu Jual = `pos_visible=1`, Varian SKU = `pos_visible=0`).

### 1. Daftar menu (katalog)
`menus.service.ts → listMenus` (token owner → ikut kirim kolom `cost`)
```sql
SELECT m.*            -- termasuk cost (owner-only), is_active, pos_visible
FROM menus m
WHERE m.is_active = 1   -- saat "tampilkan nonaktif" dimatikan; includeHidden=true → semua nilai pos_visible
ORDER BY m.category ASC, m.name ASC;

-- + relasi tiap menu (dimuat sebagai query terpisah per relasi, bukan 1 JOIN):
--   portion_stocks, menu_option_groups(+menu_options),
--   menu_variants(+menu_variant_options), paket_components(+paket_choice_options)
```

### 2. Tambah / ubah menu (MenuFormModal)
`menus.service.ts → upsertMenu` (1 transaksi besar; varian/opsi/paket dicocokkan in-place — preserve id)
```sql
-- header menu:
INSERT INTO menus (name, category, price, cost, stock_type, min_stock, image_url, kind, pos_visible, is_active) VALUES (...);  -- tambah
UPDATE menus SET name=:nama, category=:kategori, price=:harga, cost=:modal, ... WHERE id = :id;                                -- ubah

-- lalu rekonsiliasi (tambah/ubah/hapus seperlunya):
--   menu_variants (+ menu_variant_options)      -- untuk menu jenis 'variant'
--   menu_option_groups (+ menu_options)         -- opsi (mis. suhu)
--   paket_components (+ paket_choice_options)    -- untuk menu jenis 'paket'
--   portion_stocks                              -- kalau stock_type = 'portion'
```

### 3. Nonaktifkan / aktifkan menu (MenuJualTab)
`menus.service.ts → deactivateMenu / reactivateMenu`
```sql
UPDATE menus SET is_active = 0 WHERE id = :id;   -- nonaktifkan (soft, tetap di katalog)
UPDATE menus SET is_active = 1 WHERE id = :id;   -- aktifkan lagi
```

---

## PaymentMethodsPage (/settings) — `frontend/src/pages/PaymentMethodsPage.tsx`

Owner-only. 5 tab: Metode, Bank, Pajak, Jam Shift, Identitas.

### 1. Daftar metode bayar (+ bank tiap metode)
`paymentMethod.service.ts → list`
```sql
SELECT * FROM payment_methods ORDER BY display_order;        -- owner: termasuk is_active = 0
-- bank yang terpasang di tiap metode (via junction):
SELECT pmb.payment_method_id, b.id, b.name
FROM payment_method_banks pmb
JOIN banks b ON b.id = pmb.bank_id;
```

### 2. Daftar bank
`bank.service.ts → list`
```sql
SELECT * FROM banks ORDER BY name ASC;
```

### 3. CRUD metode bayar (tab Metode)
```sql
INSERT INTO payment_methods (code, label, color_hex, icon_name, requires_bank, allow_dine_in, allow_takeaway, is_active, display_order) VALUES (...);
UPDATE payment_methods SET label=:label, color_hex=:warna, is_active=:aktif, ... WHERE id=:id;
-- pasang / lepas bank ke metode (junction):
INSERT INTO payment_method_banks (payment_method_id, bank_id) VALUES (:m, :b);
DELETE FROM payment_method_banks WHERE payment_method_id=:m AND bank_id=:b;
```

### 4. CRUD bank (tab Bank)
```sql
INSERT INTO banks (name, is_active) VALUES (:nama, 1);
UPDATE banks SET name=:nama, is_active=:aktif WHERE id=:id;
```

### 5. Pajak / Jam Shift / Identitas — `app_settings` (baris tunggal id = 1)
`settings.service.ts → get / update`
```sql
SELECT * FROM app_settings WHERE id = 1;

-- tab Pajak:
UPDATE app_settings SET tax_enabled=:on, tax_rate=:persen, tax_charged_to_customer=:bebankan WHERE id = 1;
-- tab Jam Shift:
UPDATE app_settings SET shift_pagi_start=:pagi, shift_changeover=:ganti, shift_malam_end=:malam WHERE id = 1;
-- tab Identitas:
UPDATE app_settings SET restaurant_name=:nama, restaurant_address=:alamat, opening_hours=:jam,
                        restaurant_phone=:telp, restaurant_logo_url=:logo WHERE id = 1;
```

---

## LaporanPage (/laporan) — `frontend/src/pages/LaporanPage.tsx` (4 tab di `pages/owner-dashboard/`)

Owner-only analitik. **Filter dasar yang sama di semua tab**: `transactions` dengan `status='paid'`
+ `merged_into_id IS NULL` + business day (`shifts.date`) di rentang periode. Atribusi omzet pakai
`shifts.date` (bukan jam bayar). Backend menarik baris mentah lalu mengelompokkan di JavaScript —
SQL di bawah = bentuk **setara** hasilnya.

### Ringkasan (RingkasanTab) — `getOwnerReport`
```sql
-- omzet + jumlah transaksi per metode bayar:
SELECT tp.method, SUM(tp.amount) AS omzet, COUNT(DISTINCT t.id) AS jml_tx
FROM transactions t
JOIN transaction_payments tp ON tp.transaction_id = t.id
JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY tp.method;
-- COGS (modal) = Σ (unit_cost × qty) item terjual; laba = omzet − COGS − PB1_ditanggung.
-- Tagihan bulan: SELECT SUM(amount) FROM bills WHERE month = :bulan;
```

### Menu (MenuPerformanceTab) — `getOwnerMenuPerformance`
```sql
SELECT ti.menu_id, m.name, m.category,
       SUM(ti.qty) AS terjual, SUM(ti.subtotal) AS omzet, SUM(ti.unit_cost * ti.qty) AS modal
FROM transaction_items ti
JOIN transactions t ON t.id = ti.transaction_id
JOIN shifts sh ON sh.id = t.shift_id
JOIN menus m ON m.id = ti.menu_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY ti.menu_id
ORDER BY omzet DESC
LIMIT 15;
```

### Tren (TrendTab) — `getOwnerTrend`
```sql
-- omzet per hari (atau per jam untuk rentang pendek):
SELECT sh.date, SUM(t.total) AS omzet
FROM transactions t JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY sh.date ORDER BY sh.date;
-- "jam ramai" = SUM(total) dikelompokkan per JAM dari t.created_at.
```

### Kasir (StaffTab) — `getOwnerStaff`
```sql
-- performa per kasir (atribusi = pemilik shift):
SELECT sh.cashier_id, u.name, COUNT(DISTINCT t.shift_id) AS jml_shift,
       COUNT(*) AS jml_tx, SUM(t.total) AS omzet
FROM transactions t
JOIN shifts sh ON sh.id = t.shift_id
JOIN users u ON u.id = sh.cashier_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY sh.cashier_id ORDER BY omzet DESC;
-- + riwayat setoran periode itu (settlements + settlement_method_counts).
```
> StaffTab juga punya aksi review setoran → lihat **SettlementPage › Review/Edit**.

## Dashboard (/dashboard) — beda per role

### Owner (OwnerDashboard)
= `getOwnerReport` (sama dengan **Ringkasan** di atas) + preview menu/tren/kasir.

### Kasir (CashierDashboard) — `getCashierDashboard`
```sql
-- shift aktif kasir ini:
SELECT * FROM shifts WHERE cashier_id = :id AND closed_at IS NULL ORDER BY created_at DESC LIMIT 1;
-- omzet hari ini per metode:
SELECT tp.method, SUM(tp.amount)
FROM transactions t JOIN transaction_payments tp ON tp.transaction_id = t.id
JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date = :hari_ini
GROUP BY tp.method;
-- jumlah pesanan masih terbuka hari ini:
SELECT COUNT(*) FROM transactions t JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'open' AND t.merged_into_id IS NULL AND sh.date = :hari_ini;
-- top 5 menu hari ini + split dine_in/takeaway (GROUP BY order_type).
```

### Pelayan (WaiterDashboard) — `getWaiterDashboard`
```sql
-- jumlah & contoh stok porsi yang menipis (current_qty <= min_stock):
SELECT ps.*, m.name FROM portion_stocks ps JOIN menus m ON m.id = ps.menu_id
WHERE m.is_active = 1 ORDER BY ps.current_qty ASC;
-- kasir yang sedang bertugas hari ini:
SELECT sh.*, u.name FROM shifts sh JOIN users u ON u.id = sh.cashier_id
WHERE sh.closed_at IS NULL AND sh.date = :hari_ini ORDER BY sh.created_at DESC;
```
