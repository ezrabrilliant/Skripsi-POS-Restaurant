# Daftar Tunggu Meja (Waiting List)

Penjelasan fitur **Daftar Tunggu** + bekal jawaban untuk sidang. Ditulis sederhana.

File terkait:
- Tampilan: [`frontend/src/components/waiting/WaitingListPanel.tsx`](../../frontend/src/components/waiting/WaitingListPanel.tsx)
- Otak/aksi: [`frontend/src/features/waiting/useWaitingList.ts`](../../frontend/src/features/waiting/useWaitingList.ts)
- Hitungan meja kosong: [`frontend/src/lib/waiting.ts`](../../frontend/src/lib/waiting.ts)
- Backend: `backend/src/modules/waiting/` (routes / controller / service / schema)
- Data: tabel `WaitingEntry` di `backend/prisma/schema.prisma`

---

## 1. Buat apa fitur ini?

Mencatat pelanggan yang ingin makan di tempat **saat semua meja sedang penuh**. Tanpa ini,
pelayan tidak punya cara mencatat siapa yang menunggu dan urutannya.

Sifatnya **fitur tambahan**. Kalau masih ada meja kosong, alur normal tidak berubah —
kasir/pelayan tetap pilih meja seperti biasa.

## 2. Cara kerja singkat

1. Tekan tombol **Daftar Tunggu** (di bawah pemilih meja). Tombol ini **ditonjolkan** (kuning)
   saat semua meja penuh.
2. Laci geser terbuka: isi **nama pelanggan** + **jumlah orang** (catatan opsional) → **Tambah ke Antrian**.
3. Antrian tampil urut paling lama di atas (FIFO).
4. Begitu sebuah meja kosong, tiap baris antrian punya tombol **Panggil**:
   - **Panggil** → pelanggan didudukkan ke **meja kosong pertama**, meja itu langsung terpilih di
     POS (siap input pesanan), dan antriannya keluar dari daftar.
   - **Batal** (ikon tong sampah) → pelanggan pergi/batal menunggu, keluar dari daftar.
5. Saat semua meja masih penuh, tombol Panggil **mati** + ada keterangan "Semua meja penuh."

## 3. Aturan penting

- **Panggil ≠ Batal.** Panggil = pelanggan **kebagian meja** (status `seated`, dicatat meja + jam).
  Batal = pelanggan **pergi** (status `cancelled`). Keduanya keluar dari daftar, tapi alasannya beda
  dan sama-sama disimpan sebagai riwayat.
- **Batas jumlah orang = 40** (total kapasitas kursi resto: 9 meja = 40 kursi). Dijepit saat diketik
  di frontend + ditolak lagi di backend.
- Data antrian disimpan di **server** (bukan browser), disegarkan berkala (~30 detik) supaya
  antrian yang dicatat satu perangkat ikut terlihat di perangkat lain.

## 4. Yang SENGAJA tidak dibuat (di luar lingkup)

- **Reservasi** (booking untuk waktu mendatang) — domain berbeda, lihat Q&A di bawah.
- **Notifikasi SMS/WA** ke pelanggan.
- **Pencocokan otomatis** rombongan ke kapasitas meja (diserahkan ke penilaian pelayan).

---

## 5. Bekal sidang — kemungkinan pertanyaan penguji → jawaban

**Q: Apa fungsi fitur Daftar Tunggu ini?**
> Mencatat pelanggan walk-in yang ingin makan di tempat saat semua meja sedang penuh. Tanpa ini,
> kasir/pelayan tidak punya cara mencatat siapa yang menunggu dan urutannya. Sifatnya fitur
> tambahan — kalau masih ada meja kosong, alur normal tidak berubah sama sekali.

**Q: Kenapa bukan sistem reservasi?**
> Daftar Tunggu menangani pelanggan yang **sudah di tempat**, real-time, urut datang (FIFO).
> Reservasi itu domain berbeda: berbasis **waktu mendatang**, butuh tanggal/jam, kebijakan no-show,
> dan hold meja. Karena fokus skripsi pada operasional dine-in di tempat, reservasi sengaja saya
> tetapkan di luar lingkup — tapi arsitekturnya sudah siap diperluas (tinggal tambah kolom tanggal
> & status di tabel `WaitingEntry`).

**Q: "Jumlah orang" buat apa? Sistem pakai datanya tidak?**
> Itu informasi pendukung keputusan pelayan, bukan otomasi. Penataan meja di resto ini fleksibel —
> bisa digeser/digabung tergantung rombongan. Maka pelayan yang menilai: rombongan ini cukup satu
> meja, atau perlu gabung meja (fitur gabung meja sudah ada). Inputnya saya batasi maksimal 40
> sesuai total kapasitas kursi fisik resto, supaya angkanya tetap masuk akal.

**Q: Bedanya tombol Panggil dan Batal?**
> Berlawanan secara makna. Panggil = pelanggan kebagian meja (status `seated`, dicatat meja + jam).
> Batal = pelanggan pergi/batal menunggu (status `cancelled`). Keduanya mengeluarkan dari daftar
> aktif, tapi dengan alasan berbeda — sistem menyimpannya sebagai riwayat.

**Q: Saat Panggil, kenapa meja dipilih otomatis, bukan kasir yang pilih?**
> Untuk kesederhanaan, Panggil mengarah ke meja kosong pertama lalu langsung membuka input pesanan
> di meja itu. Kalau kasir mau meja lain, dia tetap bebas memilih lewat pemilih meja biasa. Saya
> pilih jalan paling sederhana yang menghindari langkah tambahan; otomasi pemilihan meja tidak saya
> tambahkan agar tidak over-engineering.

**Q: Datanya tersimpan di mana? Hilang kalau browser ditutup?**
> Tersimpan di server (tabel `WaitingEntry`), bukan di browser. Jadi antrian yang dicatat satu
> perangkat ikut terlihat di perangkat lain. Daftar disegarkan berkala (~30 detik), mekanisme yang
> sama dengan data shift & meja.

**Q: Kalau dua perangkat memanggil antrian yang sama bersamaan?**
> Ada guard di backend: hanya entri berstatus `waiting` yang bisa dipanggil. Perangkat kedua akan
> dapat pesan error, dan tampilannya menyesuaikan saat refresh berikutnya. Jadi tidak ada antrian
> dobel.

**Q: Validasinya bagaimana? Bisa diisi sembarang?**
> Validasi dua lapis: di frontend (nama wajib, jumlah orang dijepit 1–40 saat diketik) untuk UX
> cepat, dan di backend (schema Zod) sebagai otoritas final yang tidak bisa dilewati walau lewat
> API langsung.

**Q: Kenapa tidak ada notifikasi SMS/WA ke pelanggan?**
> Di luar lingkup. Resto ini skala kecil (9 meja) dan pelanggan menunggu di tempat, jadi pemanggilan
> cukup lisan oleh pelayan. Notifikasi otomatis menambah ketergantungan layanan eksternal yang tidak
> sebanding manfaatnya untuk skala ini.

**Q: Kenapa meja tidak dilacak / direkomendasikan / disesuaikan dengan kapasitas antrian?**
> Mejanya fleksibel, Pak — bisa digabung atau dipisah tergantung rombongan. Kalau sistem ikut
> melacak dan mencocokkan kapasitas meja dengan antrian, pelayan jadi kerja dua kali: sudah
> menggabung meja secara fisik, masih harus mengedit data meja di sistem. Padahal saat ramai justru
> tidak sempat mengurus itu. Jadi saya sengaja buat sesederhana mungkin — pelayan tinggal menilai
> sendiri di lapangan — supaya cepat dipakai dan tidak membingungkan.

**Q (lanjutan): Berarti datanya tidak akurat dong?**
> Yang penting akurat itu transaksi dan pembayarannya, Pak — itu tetap presisi per meja. Penataan
> kursi sifatnya operasional sesaat, tidak memengaruhi pencatatan keuangan, jadi tidak perlu dilacak
> sistem.

> **Inti pertahanan:** saya memilih *tidak* membuat fitur pelacakan kapasitas justru karena memahami
> alur kerja nyata — bukan karena keterbatasan. Pola jawabannya: realita lapangan → kalau dipaksa
> otomatis, pelayan kerja dua kali saat ramai → maka keputusan desain saya buat sesederhana mungkin.
