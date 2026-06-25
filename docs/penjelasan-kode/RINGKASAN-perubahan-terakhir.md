# 📿 Ringkasan perubahan beberapa sesi terakhir

> Tujuan: biar kamu nyambung lagi — "beberapa sesi terakhir aku ngapain aja?". Bahasa sederhana, dikelompokkan per area. Dibuat 2026-06-16.

> Catatan status: yang ada tanda **(tersimpan)** sudah masuk git. Yang **(belum disimpan)** masih di working tree (belum di-commit).

---

## 1. Stok tidak boleh minus 🥡
**Apa:** dulu stok bisa jadi minus kalau dua kasir jualan barang yang sama bersamaan. Sekarang dijaga di dua lapis: server menolak kalau stok kurang, dan layar kasir sudah mematikan tombol menu yang stoknya habis.

**Kenapa:** menghindari "jual barang yang sebenarnya sudah habis".

**File:** [useStock.ts](../../frontend/src/hooks/useStock.ts) (penghitung sisa stok terpusat) **(tersimpan)**, [lib/stock.ts](../../frontend/src/lib/stock.ts), [MenuGrid.tsx](../../frontend/src/components/MenuGrid.tsx), [CartPanel.tsx](../../frontend/src/components/CartPanel.tsx).

**Kenapa MenuGrid & Cart banyak berubah:** keduanya sekarang menghitung sisa stok yang **sudah memperhitungkan isi keranjang** (kalau kamu sudah masukkan 3 dari 5, sisanya tampil 2). Itu butuh banyak penyesuaian kecil — kelihatannya banyak, padahal intinya satu: "tampilkan sisa stok yang jujur".

## 2. Keranjang & pesanan per meja 🪑
**Apa:** halaman kasir bisa menampilkan beberapa pesanan dalam satu meja, menggabung meja, dan mengunci meja yang sedang dibayar sebagian.

**Kenapa:** menyesuaikan cara restoran beneran jalan (satu meja bisa pesan berkali-kali; beberapa meja bayar jadi satu).

**File:** [usePosData.ts](../../frontend/src/features/pos/usePosData.ts), [CartPanel.tsx](../../frontend/src/components/CartPanel.tsx), [ActiveOrdersView.tsx](../../frontend/src/components/ActiveOrdersView.tsx).

## 3. Pembayaran (jendela Bayar) 💵
**Apa:** isi "otak" jendela Pembayaran dipindah ke satu tempat ([usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts)). Tambahan: bayar dicicil (split), input uang diterima + kembalian, langkah "periksa rincian" sebelum submit, dan struk tampil di layar.

**Kenapa:** sebelumnya logika pembayaran berserak di komponen tampilan → susah dilacak saat ada bug. Sekarang tampilan cuma menampilkan, otaknya satu pintu.

**File:** [usePaymentFlow.ts](../../frontend/src/hooks/usePaymentFlow.ts), [PaymentModal.tsx](../../frontend/src/components/PaymentModal.tsx), [receipt.ts](../../frontend/src/lib/receipt.ts).

## 4. Rekonsiliasi kas / tutup shift 🧾 (tersimpan)
**Apa:** saat tutup kas, modal awal ikut dihitung di selisih kas; field modal selalu bisa diisi.

**Kenapa:** versi lama bikin bingung (modal disembunyikan + dijumlah). Sekarang lebih lurus.

**File:** modul settlements + shifts (lihat commit `210c158`, `56dd56f`).

## 5. Merapikan kode biar gampang dibaca 🧹 (belum disimpan, sesi ini)
**Apa:**
- Logika "status meja" dipindah ke file sendiri [tableStatus.ts](../../frontend/src/lib/tableStatus.ts) + ada test-nya.
- Komentar di [usePosData.ts](../../frontend/src/features/pos/usePosData.ts) ditulis ulang pakai bahasa manusia + dibagi "BAGIAN 1–7".
- Dokumen bantu dibuat: [ALUR-CART-PEMBAYARAN.md](ALUR-CART-PEMBAYARAN.md), [PETA-usePosData.md](PETA-usePosData.md), dan file ini.

**Kenapa:** kamu merasa programnya jadi rumit & susah diikuti. Ini murni biar gampang dibaca — **tidak mengubah cara kerja apa pun**.

---

## Intinya
Kalau diringkas: **tidak banyak fitur baru** beberapa sesi ini. Sebagian besar adalah (a) menjaga stok tidak minus, (b) merapikan cara meja & pembayaran ditampilkan, dan (c) membersihkan kode + komentar biar kamu paham lagi. Yang bikin terasa "banyak berubah" di MenuGrid & Cart sebenarnya satu tema: **menampilkan sisa stok yang jujur sambil menghormati isi keranjang.**
