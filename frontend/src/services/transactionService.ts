// ============================================================
// transactionService — "loket" untuk semua urusan PESANAN
// ============================================================
//
// Anggap file ini seperti loket yang melayani semua permintaan soal pesanan.
// Saat layar perlu bikin pesanan, menambah item, atau membayar, ia menyerahkan
// tugasnya ke loket ini. Loket yang mengetuk server lalu membawa kembali
// hasilnya — layar tidak berbicara ke server sendiri.
//
// Isi file (tiap baris = satu permintaan yang bisa diajukan ke server):
//   Melihat  — list, listByTable, byId
//   Memesan  — create, addItems
//   Mengubah — updateItem, deleteItem, changeItemVariant
//   Membayar — addPayment, removePayment
//   Meja     — merge (gabung), unmerge (lepas)
//   Batal    — void
//
// Beberapa istilah yang sering muncul:
//   - "pesanan" / "transaksi" = satu bon/tagihan.
//   - "item" = satu baris menu di dalam pesanan.
//   - "makan di tempat" (dineIn) pakai meja; "bungkus" (takeaway) tidak.
//   - "shift" = sesi kerja kasir (buka kas sampai tutup kas).

import api from '@/lib/api'
import type {
  ApiResponse,
  OrderType,
  PaymentMethod,
  Transaction,
  TransactionStatus,
} from '@/types'

// Satu baris menu yang dipesan. Dipakai saat membuat pesanan baru atau menambah item.
export interface OrderItemInput {
  menuId: number
  qty: number
  // Cara lama menyimpan pilihan menu (berdasarkan nama). Masih disisakan supaya
  // pesanan lama tetap terbaca; menu baru memakai variantId/paketChoices di bawah.
  subOptionsSelected?: Record<string, string>
  // Catatan per item dari pelanggan untuk dapur (mis. "tanpa sambal").
  notes?: string
  // Varian yang dipilih, mis. Ayam "Dada" vs "Paha". Kosong untuk menu biasa dan
  // paket. Dari sinilah server tahu stok mana yang harus dikurangi.
  variantId?: number | null
  // Untuk menu paket: isian tiap slot pilihan. Kuncinya = nama slot (mis. "Minuman");
  // targetMenuId = menu yang dipilih untuk slot itu; variantId = variannya kalau
  // menunya bervarian; chosenLabel = teks pilihan yang ditampilkan di struk.
  paketChoices?: Record<
    string,
    { targetMenuId: number; variantId?: number | null; chosenLabel: string }
  >
  // Pilihan yang TIDAK mengubah harga atau stok, cuma dicatat (mis. suhu "dingin/panas").
  preferences?: { groupLabel: string; chosenLabel: string }[]
}

// Data untuk membuat pesanan baru. Nomor shift tidak ikut dikirim — server otomatis
// memakai shift yang sedang buka (ditolak kalau tidak ada, atau ada lebih dari satu).
export interface CreateTransactionPayload {
  orderType: OrderType
  tableNumber?: number
  items: OrderItemInput[]
}

export interface AddItemsPayload {
  items: OrderItemInput[]
}

// Data satu kali pembayaran. Pelanggan boleh bayar sekaligus, atau dicicil beberapa kali.
export interface AddPaymentPayload {
  method: PaymentMethod
  // Wajib diisi kalau metodenya lewat bank (mis. kartu/EDC atau transfer).
  bank?: string
  amount: number
  // Uang tunai yang diterima dari pelanggan, dipakai menghitung kembalian di struk.
  // Khusus pembayaran tunai.
  cashReceived?: number
  // Potongan harga. Hanya boleh di pembayaran pertama.
  discountAmount?: number
  // Pesanan lain di meja yang sama yang ikut digabung dan dibayar sekaligus.
  mergeSourceIds?: number[]
}

// Saringan saat mengambil daftar pesanan (untuk halaman Riwayat / POS).
export interface ListTransactionsQuery {
  status?: TransactionStatus
  shiftId?: number
  orderType?: OrderType
  date?: string
  // Rentang tanggal untuk halaman Riwayat. Kalau diisi, dipakai daripada `date`.
  fromDate?: string
  toDate?: string
}

export interface MergePayload {
  sourceIds: number[]
  targetId: number
}

export const transactionService = {
  // --- Melihat pesanan ---------------------------------------

  // Ambil daftar pesanan. Bisa disaring: status, shift, jenis (makan di
  // tempat/bungkus), satu tanggal, atau rentang tanggal.
  list: async (query: ListTransactionsQuery = {}): Promise<Transaction[]> => {
    const params: Record<string, string | number> = {}
    if (query.status) params.status = query.status
    if (query.shiftId) params.shiftId = query.shiftId
    if (query.orderType) params.orderType = query.orderType
    if (query.date) params.date = query.date
    if (query.fromDate) params.fromDate = query.fromDate
    if (query.toDate) params.toDate = query.toDate
    const res = await api.get<ApiResponse<{ transactions: Transaction[] }>>('/transactions', {
      params,
    })
    return res.data.data.transactions
  },

  // Ambil semua pesanan makan-di-tempat di satu meja. Dipakai tampilan POS yang
  // bisa berisi beberapa pesanan dalam satu meja. Urut dari yang paling lama.
  listByTable: async (
    tableNumber: number,
    status?: TransactionStatus,
  ): Promise<Transaction[]> => {
    const params: Record<string, string> = {}
    if (status) params.status = status
    const res = await api.get<ApiResponse<{ transactions: Transaction[] }>>(
      `/transactions/table/${tableNumber}`,
      { params },
    )
    return res.data.data.transactions
  },

  // Ambil detail lengkap satu pesanan (semua item + riwayat pembayarannya).
  byId: async (id: number): Promise<Transaction> => {
    const res = await api.get<ApiResponse<{ transaction: Transaction }>>(`/transactions/${id}`)
    return res.data.data.transaction
  },

  // --- Memesan -----------------------------------------------

  // Bikin pesanan baru dari isi keranjang.
  create: async (payload: CreateTransactionPayload): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      '/transactions',
      payload,
    )
    return res.data.data.transaction
  },

  // Tambah item ke pesanan yang sudah ada (mis. tamu menambah pesanan di meja yang sama).
  addItems: async (id: number, payload: AddItemsPayload): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${id}/items`,
      payload,
    )
    return res.data.data.transaction
  },

  // --- Mengubah item -----------------------------------------

  // Hapus satu item dari pesanan yang belum dibayar. Server otomatis mengembalikan
  // stoknya dan menghitung ulang total.
  deleteItem: async (transactionId: number, itemId: number): Promise<Transaction> => {
    const res = await api.delete<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${transactionId}/items/${itemId}`,
    )
    return res.data.data.transaction
  },

  // Ubah jumlah atau catatan satu item. Isi minimal salah satu. Kalau jumlahnya
  // berubah, stok ikut menyesuaikan.
  updateItem: async (
    transactionId: number,
    itemId: number,
    payload: { qty?: number; notes?: string | null },
  ): Promise<Transaction> => {
    const res = await api.patch<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${transactionId}/items/${itemId}`,
      payload,
    )
    return res.data.data.transaction
  },

  // Ganti varian / isi paket sebuah item yang sudah ada (mis. Dada -> Paha). Server
  // mengembalikan stok pilihan lama, lalu memakai stok pilihan baru, dan harga ikut
  // diperbarui. Hanya untuk pesanan yang belum dibayar.
  changeItemVariant: async (
    transactionId: number,
    itemId: number,
    payload: {
      variantId?: number | null
      paketChoices?: Record<
        string,
        { targetMenuId: number; variantId?: number | null; chosenLabel: string }
      >
      preferences?: { groupLabel: string; chosenLabel: string }[]
    },
  ): Promise<Transaction> => {
    const res = await api.patch<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${transactionId}/items/${itemId}/variant`,
      payload,
    )
    return res.data.data.transaction
  },

  // --- Membayar ----------------------------------------------

  // Catat satu pembayaran.
  //   - Bayar sekaligus: panggil sekali, jumlahnya = total.
  //   - Bayar dicicil: panggil beberapa kali sampai jumlahnya menutup total.
  // Begitu lunas, server otomatis menandai pesanan "sudah dibayar".
  addPayment: async (id: number, payload: AddPaymentPayload): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${id}/payments`,
      payload,
    )
    return res.data.data.transaction
  },

  // Batalkan satu pembayaran yang tadi dicatat. Hanya boleh selama pesanan belum lunas.
  removePayment: async (id: number, paymentId: number): Promise<Transaction> => {
    const res = await api.delete<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${id}/payments/${paymentId}`,
    )
    return res.data.data.transaction
  },

  // --- Batal -------------------------------------------------

  // Batalkan seluruh pesanan. Stok yang tadi dipakai dikembalikan.
  void: async (id: number): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${id}/void`,
    )
    return res.data.data.transaction
  },

  // --- Gabung meja -------------------------------------------

  // Gabungkan beberapa pesanan jadi satu — dipakai untuk gabung meja, atau menambah
  // pesanan ke meja yang sama. Pesanan asal "menempel" ke pesanan tujuan. Server
  // memeriksa: harus shift yang sama, semua belum dibayar, dan belum pernah digabung
  // ke pesanan lain.
  merge: async (payload: MergePayload): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      '/transactions/merge',
      payload,
    )
    return res.data.data.transaction
  },

  // Lepas lagi pesanan yang tadi digabung supaya berdiri sendiri. Server memeriksa:
  // pesanan asal memang sedang digabung, asal dan tujuan belum dibayar, dan pesanan
  // tujuan belum punya pembayaran apa pun.
  unmerge: async (sourceId: number): Promise<Transaction> => {
    const res = await api.post<ApiResponse<{ transaction: Transaction }>>(
      `/transactions/${sourceId}/unmerge`,
    )
    return res.data.data.transaction
  },
}
