# 🔍 Audit: fitur mana yang bikin rumit (dan seberapa perlu)

> Tujuan: bantu kamu memutuskan **apakah ada fitur yang sebaiknya disederhanakan atau dibuang** supaya program balik simpel. Ini penilaian jujur, bukan ajakan menghapus — keputusan tetap di kamu. Dibuat 2026-06-16.

> ## ✅ KEPUTUSAN EZRA (2026-06-16)
> - **Gabung meja → sering/penting → DIPERTAHANKAN.**
> - **Bayar sebagian/cicil → pernah/perlu → DIPERTAHANKAN.**
>
> Artinya: kerumitan POS sekarang **bukan karena fitur tak terpakai**, tapi karena restorannya memang butuh hal-hal itu. Jadi jalan yang benar = **lebih paham** (peta + komentar + dokumen), BUKAN membuang fitur. Itu yang sudah dikerjakan sesi ini.

## Cara baca tabel
- **Rumit** = seberapa banyak kode + cabang logika yang dia bawa.
- **Perlu** = seberapa sering kemungkinan dipakai di restoranmu (HANYA kamu yang tahu pasti).
- Kalau **Rumit tinggi + Perlu rendah** → kandidat kuat untuk disederhanakan.

| Fitur | Rumit | Perlu | Catatan |
|---|---|---|---|
| **Gabung meja** (beberapa meja bayar jadi satu) | 🔴 Tinggi | ❓ kamu yang tahu | Penyumbang kerumitan TERBESAR. Bawa: penanda `mergedIntoId`, meja "sudah digabung", lepas-gabung, bayar-di-meja-tujuan, pemilih pesanan di jendela bayar. |
| **Bayar dicicil / sebagian** (bayar belum lunas dulu) | 🟠 Sedang-tinggi | ❓ kamu yang tahu | Bawa: kunci meja saat dicicil, aturan `isPerOrderPayLocked`, mode "split", hapus cicilan. |
| **Split tender** (1 tagihan, >1 metode, mis. sebagian cash sebagian QRIS) | 🟠 Sedang | ❓ | Bagian dari jendela bayar yang sama dengan "dicicil". |
| **Varian & paket** (Dada/Paha, paket pilih lauk) | 🟡 Sedang | 🟢 Tinggi | Inti dari menu kamu. Rumit tapi memang dibutuhkan. Pertahankan. |
| **Ubah item pesanan terbuka** (ganti jumlah/catatan/varian) | 🟡 Sedang | 🟢 Tinggi | Wajar — pelayan sering perlu mengoreksi pesanan. Pertahankan. |
| **Kembalian + struk di layar** | 🟢 Rendah | 🟢 Tinggi | Murah & berguna. Pertahankan. |
| **Mode tampilan** (lihat / input / tambah pesanan) | 🟡 Sedang | 🟢 Tinggi | Konsekuensi wajar dari "satu meja bisa banyak pesanan". |

---

## Dua kandidat yang paling layak kamu pertimbangkan

### 1. Gabung meja 🔴
Ini sumber kerumitan nomor satu. Hampir separuh logika "status meja" ada karena fitur ini (`mergedAway`, `mergedInGroups`, lepas-gabung, bayar-meja-tujuan).

**Pertanyaan untuk kamu:** di restoranmu, seberapa sering pelanggan minta gabung tagihan antar meja?
- Kalau **sering** → biarkan, ini memang kebutuhan nyata.
- Kalau **jarang/tidak pernah** → kita bisa pertimbangkan menyederhanakan (mis. gabung cukup dilakukan dari satu halaman saja, atau dihapus) → kode POS bisa turun banyak.

### 2. Bayar dicicil sebagian 🟠
Membayar tagihan **belum lunas** (nanti dilanjut) membawa aturan kunci yang lumayan ribet (meja terkunci, pesanan lain tidak boleh ikut dicicil, dll).

**Pertanyaan untuk kamu:** apakah pelanggan benar-benar pernah bayar setengah dulu lalu sisanya nanti?
- Kalau **tidak** → kita bisa sederhanakan jadi "bayar = harus lunas" saja. Itu membuang banyak aturan kunci + mode split. (Catatan: **split tender** — satu tagihan dibayar pakai 2 metode sekaligus — beda hal dan biasanya tetap berguna.)

---

## Saran langkah
Jangan buru-buru hapus apa pun. Urutan amannya:
1. Kamu jawab dua pertanyaan di atas (gabung meja sering? cicil sebagian pernah?).
2. Kalau ada yang "jarang/tidak pernah", aku bantu **petakan dulu** dampak penyederhanaannya (file apa saja, risiko apa) sebelum menyentuh kode.
3. Baru kita putuskan disederhanakan/dibuang — satu fitur per sesi, dengan test sebagai jaring pengaman.

> Prinsipnya: **fitur yang tidak dipakai tapi bikin rumit itu beban**, bukan nilai tambah. Membuang yang tidak terpakai = bikin program lebih simpel tanpa kehilangan apa-apa.
