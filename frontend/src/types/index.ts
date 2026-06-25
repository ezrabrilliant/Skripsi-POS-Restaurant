// ============================================================
// types — "kamus" semua bentuk data di aplikasi
// ============================================================
//
// Daftar bentuk data yang dipakai bersama seluruh frontend: User, Menu, Pesanan,
// Keranjang, Shift, Setoran, Stok, dll. Tiap "interface" hanya mendaftar field apa
// saja yang dimiliki sebuah objek beserta tipenya — supaya editor bisa mengingatkan
// kalau ada salah ketik, dan kita tahu data apa yang datang dari server.
//
// Tidak ada logika di sini, murni daftar. Server mengirim data dengan nama field
// yang sama persis seperti di sini.
//
// Beberapa istilah yang sering muncul:
//   - "varian"     = pilihan di dalam satu menu (mis. Ayam Dada / Paha).
//   - "paket"      = menu gabungan: ada item tetap + slot pilihan.
//   - "stok target"= stok (bahan) mana yang dikurangi saat sebuah item terjual.
//   - "shift"      = sesi kerja kasir (buka kas sampai tutup kas).
//   - "PB1"        = pajak restoran.

// ============================================================
// User
// ============================================================

export type UserRole = 'owner' | 'cashier' | 'waiter'

export interface User {
  id: number
  name: string
  role: UserRole
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Pemilik',
  cashier: 'Kasir',
  waiter: 'Pelayan',
}

// ============================================================
// Menu
// ============================================================

export type StockType = 'portion' | 'linked' | 'nonStock'

/**
 * Cara LAMA menyimpan isi paket (masih dipakai sebagian halaman). Isinya:
 * - fixedItems: menu yang SELALU ada di paket. Stoknya otomatis dikurangi; yang
 *   tidak dilacak stoknya cuma jadi catatan.
 * - choices: slot pilihan untuk pelanggan (mis. "Pilih Ayam", "Pilih Minuman").
 *   Tiap opsi punya teks tampilan + stok mana yang dikurangi (null = cuma info).
 */
export type LinkedSubOptions = { stockTarget: string }

export type PaketChoiceOption = {
  label: string
  stockTarget: string | null
}

export type PaketChoice = {
  key: string
  label: string
  options: PaketChoiceOption[]
}

export type PaketSubOptions = {
  description?: string
  fixedItems: string[]
  choices: PaketChoice[]
}

export type SubOptions = LinkedSubOptions | PaketSubOptions | null

// ============================================================
// Katalog menu: Varian, Grup Opsi, dan Komponen Paket
// ============================================================
// Cara BARU menyimpan menu bervarian & paket (menggantikan cara lama di atas).
// Bentuknya sama persis dengan yang dikirim server. Cara lama di atas masih
// dipertahankan untuk halaman yang belum dipindah.

/** Jenis menu: 'simple' (satu harga, tanpa varian), 'variant' (punya beberapa varian
 * dengan harga masing-masing), atau 'paket' (gabungan item tetap + slot pilihan). */
export type MenuKind = 'simple' | 'variant' | 'paket'

/** Satu opsi di dalam sebuah grup (mis. "Paha"/"Dada" untuk grup "Bagian Ayam"). */
export interface Option {
  id: number
  label: string
  displayOrder: number
}

/** Grup opsi pada menu. affectsVariant=true → opsi di grup ini ikut menentukan varian
 * & harga (mis. "Bagian Ayam"). affectsVariant=false → cuma catatan, tidak mengubah
 * harga/stok (mis. suhu "dingin/panas"). */
export interface OptionGroup {
  id: number
  name: string
  affectsVariant: boolean
  displayOrder: number
  options: Option[]
}

/** Satu varian yang bisa dijual dari menu bervarian, dengan harga sendiri.
 * stockTargetMenuId = stok mana yang dikurangi saat varian ini terjual (null = tidak
 * dilacak). optionIds = opsi-opsi penyusun varian ini. */
export interface MenuVariant {
  id: number
  label: string
  price: number
  stockTargetMenuId: number | null
  /** Sumber harga modal untuk varian yang tidak punya stok sendiri. Kalau kosong,
   *  server memakai stockTargetMenuId. */
  costSourceMenuId: number | null
  isActive: boolean
  displayOrder: number
  optionIds: number[]
}

/** Satu opsi pada slot pilihan paket. upcharge = tambahan harga kalau opsi ini dipilih
 * (mis. ganti ke minuman jumbo +Rp3.000). */
export interface PaketChoiceOptionDetail {
  id: number
  label: string
  targetMenuId: number | null
  targetVariantId: number | null
  upcharge: number
}

/** Satu komponen paket: 'fixed' (item tetap, selalu termasuk) atau 'choice' (slot yang
 * dipilih pelanggan). targetMenuId/targetVariantId = stok yang dikurangi (untuk fixed). */
export interface PaketComponent {
  id: number
  kind: 'fixed' | 'choice'
  label: string
  qty: number
  displayOrder: number
  targetMenuId: number | null
  targetVariantId: number | null
  choiceOptions: PaketChoiceOptionDetail[]
}

/** Pilihan yang tercatat pada satu item pesanan: isian slot paket (isPreference=false)
 * atau preferensi bebas seperti suhu (isPreference=true). */
export interface TransactionItemSelection {
  groupOrSlotLabel: string
  chosenLabel: string
  targetMenuId: number | null
  targetVariantId: number | null
  isPreference: boolean
}

export interface MenuPortionStockView {
  currentQty: number
  minStock: number
  openingQtyToday: number
  openingQtyDate: string
  updatedAt: string
}

export interface Menu {
  id: number
  name: string
  category: string
  price: number
  stockType: StockType
  /** Jenis menu (simple/variant/paket). */
  kind: MenuKind
  /** Tampil di layar Kasir? Stok bahan (mis. "Paha Ayam Bakar") disetel false supaya
   * tersembunyi dari kasir, tapi tetap bisa jadi target stok. */
  posVisible: boolean
  minStock: number | null
  imageUrl: string | null
  subOptions: SubOptions
  isActive: boolean
  createdAt: string
  updatedAt: string
  portionStock: MenuPortionStockView | null
  // Hanya terisi kalau daftar menu diminta lengkap dengan info laris (di POS).
  salesCount?: number
  /** Isi katalog (grup opsi / varian / komponen paket). Kosong untuk menu simple. */
  optionGroups?: OptionGroup[]
  variants?: MenuVariant[]
  paketComponents?: PaketComponent[]
  /** Harga modal (HPP) per porsi. Hanya dikirim untuk pemilik; kasir/publik tidak
   * menerima field ini. Kosong untuk menu varian/paket induk. */
  cost?: number | null
}

// ============================================================
// Data form simpan menu (buat / ubah)
// ============================================================
// Bentuk data yang dikirim form halaman Menu saat menyimpan menu — sekalian dengan
// varian & paketnya. Server memakai satu bentuk yang sama untuk buat maupun ubah.

/** Satu opsi saat menyimpan grup opsi. */
export interface OptionUpsertPayload {
  label: string
  displayOrder: number
}

/** Satu grup opsi saat menyimpan menu. */
export interface OptionGroupUpsertPayload {
  name: string
  affectsVariant: boolean
  displayOrder: number
  options: OptionUpsertPayload[]
}

/** Satu varian saat menyimpan menu. optionLabels = pasangan { nama grup → opsi terpilih },
 * hanya untuk grup yang menentukan varian. */
export interface MenuVariantUpsertPayload {
  optionLabels: Record<string, string>
  label: string
  price: number
  stockTargetMenuId: number | null
  /** Sumber modal untuk varian yang tidak punya stok sendiri. */
  costSourceMenuId?: number | null
  isActive: boolean
  displayOrder: number
}

/** Satu opsi pilihan paket saat menyimpan menu. */
export interface PaketChoiceOptionUpsertPayload {
  label: string
  targetMenuId: number | null
  targetVariantId: number | null
  upcharge: number
}

/** Satu komponen paket saat menyimpan menu. */
export interface PaketComponentUpsertPayload {
  kind: 'fixed' | 'choice'
  label: string
  qty: number
  displayOrder: number
  targetMenuId: number | null
  targetVariantId: number | null
  choiceOptions: PaketChoiceOptionUpsertPayload[]
}

/** Data lengkap untuk menyimpan satu menu beserta varian & paketnya.
 *  optionGroups/variants/paketComponents boleh dikirim kosong ([]). */
export interface MenuUpsertPayload {
  name: string
  category: string
  price: number
  imageUrl?: string | null
  kind: MenuKind
  posVisible: boolean
  stockType: StockType
  minStock?: number | null
  optionGroups: OptionGroupUpsertPayload[]
  variants: MenuVariantUpsertPayload[]
  paketComponents: PaketComponentUpsertPayload[]
  /** Harga modal (HPP). Khusus pemilik; server mencatat tiap perubahannya. Biarkan
   *  kosong untuk menu varian/paket induk. */
  cost?: number | null
}

// ============================================================
// Order / Transaction
// ============================================================

export type OrderType = 'dineIn' | 'takeaway'

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dineIn: 'Dine-in',
  takeaway: 'Takeaway',
}

export type TransactionStatus = 'open' | 'paid' | 'void'

/** Kode metode bayar berupa teks bebas (mis. "cash", "qris") yang sumbernya daftar
 * metode bayar di server — bukan daftar tetap di frontend. Ambil detail label/warna/
 * ikon lewat paymentMethodService.list(). */
export type PaymentMethod = string

/** Satu kali pembayaran pada sebuah pesanan. Bayar sekaligus = 1 baris; bayar dicicil
 * = beberapa baris. Jumlah semua baris = total pesanan saat sudah lunas. */
export interface TransactionPayment {
  id: number
  method: PaymentMethod
  bank: string | null
  amount: number
  /** Uang tunai yang diterima dari pelanggan untuk pembayaran ini. null = non-tunai /
   *  data lama. Kembalian = cashReceived − amount. Dipakai di struk. */
  cashReceived: number | null
  recordedAt: string
  recordedById: number
  recordedByName: string
}

export interface TransactionItem {
  id: number
  menuId: number
  menuName: string
  qty: number
  unitPrice: number
  subtotal: number
  /** Cara lama menyimpan pilihan paket (berdasarkan nama). */
  subOptionsSelected: Record<string, string> | null
  /** Catatan per item untuk dapur (mis. "kurang manis", "pedas level 2",
   * "panas"/"dingin"). */
  notes: string | null
  /** Varian yang terjual (null untuk menu biasa/paket). Dipakai juga untuk mengisi
   * ulang pilihan saat mengubah varian item. */
  variantId?: number | null
  /** Teks varian untuk ditampilkan (kalau dikirim server). */
  variantLabel?: string | null
  /** Pilihan paket + preferensi pada item ini (kalau ada). */
  selections?: TransactionItemSelection[]
  createdAt: string
}

/** Ringkasan pesanan lain yang digabung ke pesanan ini, untuk struk gabungan.
 * Hanya ada saat mengambil detail satu pesanan. */
export interface TransactionMergedSource {
  id: number
  tableNumber: number | null
  subtotal: number
  items: TransactionItem[]
}

export interface Transaction {
  id: number
  shiftId: number
  orderType: OrderType
  /** Nomor meja 1–9 kalau makan di tempat; null kalau bungkus. */
  tableNumber: number | null
  /** Siapa yang membuat pesanan (kasir/pemilik/pelayan). */
  createdById: number
  createdByName: string
  /** Nama kasir pemilik shift saat pesanan dibuat. Untuk tampilan "oleh X · shift Y".
   * Sama dengan createdByName kalau kasir menginput pesanannya sendiri. */
  shiftCashierName: string
  status: TransactionStatus
  /** Kalau pesanan ini digabung ke pesanan lain, ini id pesanan tujuannya. */
  mergedIntoId: number | null
  subtotal: number
  discountAmount: number
  taxAmount: number
  /** PB1 yang ditanggung toko (0 kalau dibebankan ke pelanggan / pajak nonaktif). */
  taxBorneAmount: number
  total: number
  items: TransactionItem[]
  /** Daftar pembayaran (1 kalau bayar sekaligus, beberapa kalau dicicil). */
  payments: TransactionPayment[]
  /** Pesanan-pesanan yang digabung ke sini (lengkap dengan itemnya). Hanya ada saat
   * mengambil detail satu pesanan, bukan dari daftar. */
  mergedSources?: TransactionMergedSource[]
  createdAt: string
  paidAt: string | null
  voidedAt: string | null
}

// ============================================================
// Keranjang (data lokal di cartStore)
// ============================================================

export interface CartItem {
  /** Id lokal supaya dua baris menu yang sama tapi pilihannya beda tetap bisa dibedakan. */
  id: string
  menuId: number
  menuName: string
  /** Harga per unit yang dipakai keranjang. Untuk menu varian = harga varian terpilih;
   * menu biasa/paket = harga menu. */
  price: number
  qty: number
  notes: string
  /** Cara lama menyimpan pilihan paket (berdasarkan nama). */
  subOptionsSelected: Record<string, string> | null
  /** Varian terpilih (null untuk menu biasa/paket). */
  variantId?: number | null
  /** Teks varian untuk ditampilkan di baris keranjang (mis. "Paha · Bakar"). */
  variantLabel?: string | null
  /** Isian tiap slot pilihan paket. Kuncinya = nama slot (mis. "Minuman"). */
  paketChoices?: Record<
    string,
    { targetMenuId: number; variantId?: number | null; chosenLabel: string }
  > | null
  /** Preferensi yang tidak mengubah harga/stok (mis. suhu) — cuma dicatat. */
  preferences?: { groupLabel: string; chosenLabel: string }[] | null
  /** Stok yang dipakai per 1 unit item ini (dihitung saat ditambahkan). Dipakai untuk
   *  menghitung sisa stok di layar. Boleh kosong untuk item yang stoknya tak dilacak. */
  stockUsage?: { menuId: number; qty: number }[]
  subtotal: number
}

// ============================================================
// Meja
// ============================================================

export interface TableStatus {
  tableNumber: number
  status: 'empty' | 'occupied'
  transactionId?: number
  totalAmount?: number
  itemCount?: number
  createdAt?: string
}

// ============================================================
// Shift
// ============================================================

export type ShiftType = 'pagi' | 'malam'

export interface Shift {
  id: number
  date: string
  type?: ShiftType
  cashierId: number
  cashierName?: string
  openingCash: number
  closedAt: string | null
  /** true kalau shift masih buka padahal harinya sudah lewat (telat ditutup). */
  isOverdue?: boolean
  createdAt: string
}

// ============================================================
// Metode Pembayaran + Bank (data master)
// ============================================================

/** Ringkasan satu bank yang dipasang ke sebuah metode bayar. isActive=false = bank
 * dinonaktifkan (ditampilkan redup + tooltip "nonaktif"). */
export interface BankSummary {
  id: number
  name: string
  isActive: boolean
}

/** Satu metode bayar yang bisa diatur pemilik. code tidak bisa diubah setelah dibuat.
 * requiresBank=true → kasir wajib pilih bank saat bayar (mis. EDC, transfer).
 * iconName = salah satu ikon yang diizinkan. */
export interface PaymentMethodView {
  id: number
  code: string
  label: string
  colorHex: string
  iconName: string
  requiresBank: boolean
  allowDineIn: boolean
  allowTakeaway: boolean
  isActive: boolean
  displayOrder: number
  banks: BankSummary[]
  createdAt: string
  updatedAt: string
}

/** Satu bank. methodCount = berapa metode bayar yang memakai bank ini. */
export interface BankView {
  id: number
  name: string
  isActive: boolean
  methodCount: number
  createdAt: string
}

/** Total penjualan per metode bayar (untuk laporan). Sudah diurutkan dari yang terbesar. */
export interface MethodTotalEntry {
  paymentMethodCode: string
  methodLabel: string
  colorHex: string
  total: number
}

// ============================================================
// Setoran akhir hari (Settlement)
// ============================================================

/** Satu baris per metode bayar di setoran. counted = jumlah uang yang dihitung kasir;
 * system = jumlah menurut catatan; variance = selisihnya. */
export interface SettlementMethodCountView {
  paymentMethodCode: string
  methodLabel: string
  colorHex: string
  counted: number
  system: number
  /** Pembanding: tunai = catatan + modal awal; non-tunai = catatan. */
  expected: number
  variance: number
}

/** Total menurut catatan sistem per metode bayar (untuk pratinjau setoran). */
export interface SettlementSystemEntry {
  paymentMethodCode: string
  methodLabel: string
  colorHex: string
  total: number
}

/** Rincian uang masuk per bank (untuk metode yang lewat bank). */
export interface BankBreakdownEntry {
  method: string
  bank: string
  total: number
}

export type SettlementStatus = 'submitted' | 'reviewed'

export interface Settlement {
  id: number
  shiftId: number
  date: string
  cashierId: number
  cashierName: string
  reviewerId: number | null
  reviewerName: string | null
  /** Rincian hitungan per metode bayar. */
  methodCounts: SettlementMethodCountView[]
  totalCounted: number
  totalSystem: number
  /** Jumlah modal awal semua shift di tanggal ini. */
  openingCashTotal: number
  /** Total yang seharusnya ada (catatan + modal awal). */
  totalExpected: number
  totalVariance: number
  /** Catatan. Belum dipakai — disiapkan untuk nanti. */
  note: string | null
  status: SettlementStatus
  submittedAt: string
  reviewedAt: string | null
  bankBreakdown: BankBreakdownEntry[]
}

export interface SettlementPreview {
  shiftId: number
  shiftType: ShiftType
  date: string
  cashierId: number
  cashierName: string
  closedAt: string | null
  /** Total menurut catatan, per metode bayar. */
  system: SettlementSystemEntry[]
  totalSystem: number
  /** Total modal awal semua shift di tanggal ini. */
  openingCashTotal: number
  bankBreakdown: BankBreakdownEntry[]
  existingSettlementId: number | null
}

// ============================================================
// Stok porsi
// ============================================================

export interface PortionStockView {
  menuId: number
  menuName: string
  category: string
  /** Foto menu untuk thumbnail di daftar stok. null = belum berfoto. */
  imageUrl: string | null
  /** Jenis stok: portion=dilacak, linked=ikut menu lain, nonStock=tidak dilacak. */
  stockType: StockType
  /** null untuk menu non-porsi (linked/nonStock). */
  currentQty: number | null
  minStock: number | null
  openingQtyToday: number | null
  openingQtyDate: string | null
  suggestedRestockMorning: number
  isLow: boolean
  updatedAt: string
  /** Kapan terakhir di-stok manual (restock/opname). null = belum pernah / non-porsi. */
  lastStockedAt: string | null
}

export type PortionMovementReason =
  | 'order'
  | 'restockMorning'
  | 'restockEmergency'
  | 'manualAdjust'
  | 'refundVoid'

export const PORTION_REASON_LABEL: Record<PortionMovementReason, string> = {
  order: 'Penjualan',
  restockMorning: 'Restock Pagi',
  restockEmergency: 'Barang Masuk',
  manualAdjust: 'Opname / Penyesuaian',
  refundVoid: 'Refund / Void',
}

export interface PortionMovementView {
  id: number
  delta: number
  reason: PortionMovementReason
  qtyBefore: number | null
  qtyAfter: number | null
  note: string | null
  userId: number
  userName: string
  /** Tautan ke pesanan sumbernya (null kalau bukan dari penjualan). */
  transactionId: number | null
  transactionItemId: number | null
  createdAt: string
}

export interface PortionStockDetail extends PortionStockView {
  recentMovements: PortionMovementView[]
}

// ============================================================
// Harga Modal (HPP) per menu — riwayat perubahannya
// ============================================================

export type MenuCostChangeReason = 'initialSet' | 'manualEdit'
export const COST_REASON_LABEL: Record<MenuCostChangeReason, string> = {
  initialSet: 'Set Awal',
  manualEdit: 'Penyesuaian Modal',
}
export interface MenuCostMovementView {
  id: number
  costBefore: number | null
  costAfter: number | null
  reason: MenuCostChangeReason
  note: string | null
  userId: number
  userName: string
  createdAt: string
}

// ============================================================
// Bill (khusus pemilik)
// ============================================================

export type BillCategory = 'kebersihan' | 'listrik' | 'air' | 'parkir' | 'sewa'

export const BILL_CATEGORY_LABEL: Record<BillCategory, string> = {
  kebersihan: 'Iuran Kebersihan',
  listrik: 'Listrik',
  air: 'Air',
  parkir: 'Iuran Parkir',
  sewa: 'Sewa Tempat',
}

export interface Bill {
  id: number
  month: string
  category: BillCategory
  amount: number
  note: string | null
  userId: number
  userName: string
  createdAt: string
}

// ============================================================
// Daftar tunggu meja (waiting list)
// ============================================================

export type WaitingStatus = 'waiting' | 'seated' | 'cancelled'

export interface WaitingEntry {
  id: number
  name: string
  partySize: number // jumlah orang
  note: string | null
  status: WaitingStatus
  createdAt: string // dasar urutan antre (yang lebih awal didahulukan)
  seatedAt: string | null
  seatedTableNumber: number | null
  createdById: number
  createdByName: string | null
}

// ============================================================
// Bentuk balasan server (selalu sama)
// ============================================================

export interface ApiResponse<T> {
  success: boolean
  data: T
  message?: string
}
