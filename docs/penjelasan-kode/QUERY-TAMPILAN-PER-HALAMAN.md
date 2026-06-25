# 👁️ Query Tampilan (Read) per Halaman

> **Khusus query yang MENAMPILKAN data** (`SELECT`). Untuk yang menulis (INSERT/UPDATE/DELETE)
> lihat [QUERY-DATABASE.md](QUERY-DATABASE.md).
>
> - Nama kolom = **asli DB (snake_case)**: `table_number`, `order_type`, `merged_into_id`,
>   `created_by_id`, `menu_id`, `recorded_by_id`, dll.
> - Enum asli: `order_type = 'dine_in'`, `status = 'open' / 'paid' / 'void'`.
> - Relasi (Prisma `include`) di-load sebagai **beberapa query kecil**, bukan 1 JOIN raksasa —
>   di sini ditulis terpisah biar tiap query bisa langsung di-run di phpMyAdmin.

---

## Peringkat "ribet" (banyak join)

| Juara                         | Halaman                        | Kenapa                                                                                                                                                       |
| ----------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🥇 Join terdalam (1 tampilan) | **Transaksi** (detail pesanan) | rantai `transactions → users×2 → shifts → transaction_items → menus → menu_variants → transaction_item_selections → transaction_payments → users` (~8 tabel) |
| 🥈 Tabel terkait terlebar     | **Menu** (katalog)             | `menus` + 7 relasi (stok, opsi, varian, paket)                                                                                                               |
| 🥉 Data terbanyak             | **Laporan**                    | join sedang, tapi ribuan baris + `GROUP BY` agregat                                                                                                          |

---

## ⭐ Siklus satu transaksi: cart (open) → bayar → riwayat

Ini contoh transaksi yang dimaksud — data yang sama berpindah tampilan seiring statusnya berubah.

### 1) Saat OPEN — tampil di panel pesanan POS (cart)
Pesanan baru dicatat → `status = 'open'`, **belum ada** baris di `transaction_payments`.

```sql
-- pesanan yang sedang berjalan di meja:
SELECT * FROM transactions WHERE table_number = :meja AND status = 'open';

-- item + nama menunya:
SELECT ti.qty, ti.unit_price, ti.subtotal, ti.notes, m.name AS menu_name
FROM transaction_items ti
JOIN menus m ON m.id = ti.menu_id
WHERE ti.transaction_id = :id;
```

### 2) Saat DIBAYAR — status berpindah
Tekan bayar → `status` jadi `'paid'`, `paid_at` terisi, dan **muncul** baris di `transaction_payments`
(bisa >1 baris kalau split tender). *(Detail INSERT-nya ada di QUERY-DATABASE.md.)*

### 3) Di RIWAYAT (/history) — tampilan paling lengkap
Sekarang transaksi tampil utuh: header + siapa + item + varian/pilihan + pembayaran.

```sql
-- (a) header + siapa:
SELECT t.id, t.order_type, t.table_number, t.status,
       t.subtotal, t.discount_amount, t.tax_amount, t.total, t.created_at, t.paid_at,
       creator.name AS created_by_name,     -- yang input order
       cashier.name AS shift_cashier_name   -- kasir pemilik shift
FROM transactions t
JOIN users  creator ON creator.id = t.created_by_id
JOIN shifts sh      ON sh.id = t.shift_id
JOIN users  cashier ON cashier.id = sh.cashier_id
WHERE t.id = :id;

-- (b) item + nama menu + label varian:
SELECT ti.qty, ti.unit_price, ti.subtotal, ti.notes, ti.variant_id,
       m.name AS menu_name, mv.label AS variant_label
FROM transaction_items ti
JOIN menus m               ON m.id = ti.menu_id
LEFT JOIN menu_variants mv ON mv.id = ti.variant_id
WHERE ti.transaction_id = :id;

-- (c) pilihan slot paket / preferensi (suhu, dll) tiap item:
SELECT s.transaction_item_id, s.group_or_slot_label, s.chosen_label, s.is_preference
FROM transaction_item_selections s
WHERE s.transaction_item_id IN (SELECT id FROM transaction_items WHERE transaction_id = :id);

-- (d) pembayaran + siapa yang catat (split tender = beberapa baris):
SELECT tp.method, tp.bank, tp.amount, tp.cash_received, u.name AS recorded_by
FROM transaction_payments tp
JOIN users u ON u.id = tp.recorded_by_id
WHERE tp.transaction_id = :id;
```

> "Gabungan dari #N" = transaksi lain yang `merged_into_id = :id` (transaksi meja lain yang
> digabung ke bon ini); diambil dari daftar yang sama, bukan query terpisah.

---

## Per halaman — apa yang ditampilkan

### POS (/pos)

**Grid menu** (nama, harga, stok, urut terlaris):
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

**Panel pesanan** = pesanan `open` meja terpilih (lihat siklus #1 di atas) + bungkus + warna kotak meja:
```sql
SELECT * FROM transactions WHERE status = 'open' AND order_type = 'takeaway';                          -- bungkus
SELECT * FROM transactions WHERE status = 'open' AND order_type = 'dine_in' AND DATE(created_at) = CURDATE();  -- semua meja hari ini
```

### History (/history)
Daftar transaksi sesuai filter (lihat siklus #3 untuk detail tiap baris saat di-expand):
```sql
SELECT t.*, creator.name AS created_by_name, cashier.name AS shift_cashier_name
FROM transactions t
JOIN users  creator ON creator.id = t.created_by_id
JOIN shifts sh      ON sh.id = t.shift_id
JOIN users  cashier ON cashier.id = sh.cashier_id
WHERE t.created_at >= :from AND t.created_at < :to_plus_1hari
  AND t.status = :status          -- opsional
  AND t.order_type = :order_type  -- opsional
ORDER BY t.created_at DESC;
```

### Settlement (/settlement) — riwayat tutup kasir
```sql
SELECT s.*, c.name AS cashier_name, r.name AS reviewer_name
FROM settlements s
JOIN users c       ON c.id = s.cashier_id       -- kasir penutup
LEFT JOIN users r  ON r.id = s.reviewer_id       -- owner yang review (boleh NULL)
ORDER BY s.date DESC, s.submitted_at DESC;

-- rincian uang fisik vs sistem per metode (untuk selisih):
SELECT * FROM settlement_method_counts WHERE settlement_id = :id;
```

### Stock (/stock)
**Tabel stok** (nama, qty, min, terakhir di-stok):
```sql
SELECT m.id, m.name, m.category, m.stock_type, ps.current_qty, ps.min_stock
FROM menus m
LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
ORDER BY m.category ASC, m.name ASC;
```
**Riwayat pergerakan per item** (drawer):
```sql
SELECT pm.delta, pm.reason, pm.qty_before, pm.qty_after, pm.note, pm.created_at, u.name AS user_name
FROM portion_movements pm
JOIN users u ON u.id = pm.user_id
WHERE pm.menu_id = :id
ORDER BY pm.created_at DESC
LIMIT :n;
```

### Menu (/menu) — katalog (paling LEBAR)
```sql
SELECT m.*            -- termasuk cost (owner-only), is_active, pos_visible
FROM menus m
WHERE m.is_active = 1
ORDER BY m.category ASC, m.name ASC;

-- + relasi tiap menu (query terpisah per relasi):
SELECT * FROM portion_stocks        WHERE menu_id = :id;
SELECT * FROM menu_variants         WHERE menu_id = :id;           -- (+ menu_variant_options WHERE menu_variant_id IN ...)
SELECT * FROM menu_option_groups    WHERE menu_id = :id;           -- (+ menu_options WHERE option_group_id IN ...)
SELECT * FROM paket_components      WHERE menu_id = :id;           -- (+ paket_choice_options WHERE paket_component_id IN ...)
```

### Laporan (/laporan) — agregat (data TERBANYAK)
Semua tab: dasar `transactions` yang `status='paid'` + `merged_into_id IS NULL` + `shifts.date` dalam periode.

**Ringkasan** (omzet per metode):
```sql
SELECT tp.method, SUM(tp.amount) AS omzet, COUNT(DISTINCT t.id) AS jml_tx
FROM transactions t
JOIN transaction_payments tp ON tp.transaction_id = t.id
JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY tp.method;
```
**Menu terlaris**:
```sql
SELECT ti.menu_id, m.name, m.category,
       SUM(ti.qty) AS terjual, SUM(ti.subtotal) AS omzet, SUM(ti.unit_cost * ti.qty) AS modal
FROM transaction_items ti
JOIN transactions t ON t.id = ti.transaction_id
JOIN shifts sh ON sh.id = t.shift_id
JOIN menus m ON m.id = ti.menu_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY ti.menu_id
ORDER BY omzet DESC LIMIT 15;
```
**Tren omzet per hari**:
```sql
SELECT sh.date, SUM(t.total) AS omzet
FROM transactions t JOIN shifts sh ON sh.id = t.shift_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY sh.date ORDER BY sh.date;
```
**Performa kasir**:
```sql
SELECT sh.cashier_id, u.name, COUNT(DISTINCT t.shift_id) AS jml_shift, COUNT(*) AS jml_tx, SUM(t.total) AS omzet
FROM transactions t
JOIN shifts sh ON sh.id = t.shift_id
JOIN users u ON u.id = sh.cashier_id
WHERE t.status = 'paid' AND t.merged_into_id IS NULL AND sh.date >= :from AND sh.date < :to
GROUP BY sh.cashier_id ORDER BY omzet DESC;
```

> Catatan: backend mengambil baris mentah lalu mengelompokkan di JavaScript — SQL `GROUP BY` di
> atas adalah bentuk **setara** hasilnya, bukan query persis yang dijalankan.

### Dashboard (/dashboard)
- **Owner** = sama dengan Ringkasan Laporan (omzet per metode + laba).
- **Kasir** = shift aktif sendiri + omzet hari ini per metode + jumlah pesanan terbuka + top menu hari ini.
- **Pelayan** = stok porsi menipis (`current_qty <= min_stock`) + kasir yang sedang bertugas hari ini.

### Pengguna (/users) & Tagihan (/bills) & Pengaturan (/settings)
Tampilannya sederhana (1 tabel + paling banyak 1 join):
```sql
SELECT id, name, role, is_active FROM users ORDER BY role ASC, name ASC;          -- Users
SELECT b.*, u.name AS user_name FROM bills b JOIN users u ON u.id = b.user_id     -- Bills
  WHERE b.month = :bulan ORDER BY b.month DESC, b.category ASC;
SELECT * FROM payment_methods ORDER BY display_order;                              -- Settings (metode)
SELECT * FROM app_settings WHERE id = 1;                                           -- Settings (pajak/identitas/shift)
```
