# Penjelasan Kode (gaya sederhana)

Folder ini berisi penjelasan **cara kerja kode** aplikasi POS, ditulis sesederhana
mungkin supaya gampang dibaca dan dilacak — bukan dokumen skripsi/buku manual.

Tujuannya menjawab pertanyaan yang sering bikin pusing:
- "Bagian ini ada di file mana?"
- "Tombol ini kalau diklik, datanya lari ke mana?"
- "Satu halaman itu isinya component apa aja?"

## Daftar isi

| File | Isi |
|------|-----|
| [halaman-pos.md](halaman-pos.md) | **Pengantar** halaman /pos — gaya santai, dari pilih menu → keranjang → simpan → bayar. **Mulai dari sini.** |
| [ALUR-DATA-POS.md](ALUR-DATA-POS.md) | **Jejak data antar file (detail lengkap)** di /pos: Menu → Stok → Keranjang, termasuk pengecekan stok & kapan stok DB berkurang/bertambah. Pembayaran menyusul. |
| [ALUR-CART-PEMBAYARAN.md](ALUR-CART-PEMBAYARAN.md) | **Konsep status meja** (kosong/terisi/dibayar-sebagian/digabung) — kenapa status meja "dihitung", bukan disimpan. |
| [GABUNG-MEJA-DAN-ATURAN-BAYAR.md](GABUNG-MEJA-DAN-ATURAN-BAYAR.md) | **Gabung meja & aturan pembayaran** — kenapa pesanan meja lain yang digabung bisa ikut tampil di keranjang (lewat `mergedIntoId`), dan aturan bayar (mis. meja yang sudah dibayar sebagian tidak boleh digabung). |
| [DAFTAR-TUNGGU.md](DAFTAR-TUNGGU.md) | **Daftar Tunggu meja** — fitur tambahan saat semua meja penuh: catat nama + jumlah orang, tombol Panggil/Batal per antrian. Termasuk **bekal jawaban sidang** (kenapa bukan reservasi, fungsi jumlah orang, dll). |
| [pos-detail-lengkap.md](pos-detail-lengkap.md) | **Referensi lengkap** /pos end-to-end: full stack, peta component, model database + relasi, daftar endpoint (route→controller→service→tabel), alur per skenario sampai ke nama fungsi, dan indeks nama lengkap. |

> Halaman lain (Riwayat, Tutup Kasir, Menu, Stok, dll) menyusul. Mulai dari `/pos` dulu
> karena ini halaman paling inti dan paling sering dipakai.
>
> Saran baca: pahami **halaman-pos.md** dulu (gambaran besar), baru buka
> **pos-detail-lengkap.md** kalau butuh nama persis / jejak sampai database.

## Istilah singkat (biar nggak bingung baca dokumen ini)

| Istilah | Artinya sederhana |
|---------|-------------------|
| *component* | Satu potongan tampilan yang bisa dipakai ulang (mis. satu kartu, satu tombol). |
| *page* | Satu layar penuh = satu alamat URL (mis. `/pos`). Tugasnya merangkai *component*. |
| *props* | "Titipan" data/fungsi yang dikirim *page* ke *component* anaknya. |
| *state* | Data yang bisa berubah dan diingat sementara (mis. isi keranjang). |
| *store* | Tempat nyimpen *state* yang dipakai bareng banyak *component* (di sini: keranjang & login). |
| *service* | File perantara yang nelpon *backend* (mis. `transactionService`). |
| *endpoint* | Alamat di *backend* yang dipanggil (mis. `POST /transactions`). |
| *controller* / *service* (backend) | Penerima panggilan di server → yang mengurus logika + simpan ke database. |
