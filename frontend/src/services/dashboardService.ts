// ============================================================
// dashboardService — "loket" untuk Laporan & Ringkasan (Beranda)
// ============================================================
//
// Loket yang mengambil angka-angka ringkasan untuk ditampilkan di Beranda tiap
// peran. Server yang menghitung; loket ini cuma membawanya ke layar.
//
//   Pemilik — laporan keuangan lengkap (omzet, laba, pengeluaran) + analitik
//             (menu terlaris, tren, performa kasir).
//   Kasir   — ringkasan penjualan hari ini + shift yang sedang berjalan.
//   Pelayan — pengingat stok menipis + shift yang sedang buka.
//
// Di bawah ada banyak "bentuk data" (interface). Itu cuma daftar isi tiap laporan,
// supaya layar tahu kolom apa saja yang akan diterima. Fungsi yang benar-benar
// memanggil server ada di paling bawah (cari "const dashboardService").
//
// Istilah:
//   - "omzet" (revenue) = total uang masuk dari penjualan.
//   - "modal" / "COGS" = harga pokok barang yang terjual (untuk hitung laba).
//   - "laba" (profit) = omzet dikurangi semua pengeluaran.
//   - "ATV" = rata-rata nilai belanja per transaksi.

import api from '@/lib/api'
import type {
  ApiResponse,
  BankBreakdownEntry,
  MethodTotalEntry,
  ShiftType,
} from '@/types'

// ============================================================
// Bentuk data: dipakai bersama
// ============================================================

export interface ReminderCounts {
  portionLowCount: number
}

// ============================================================
// Bentuk data: Beranda Pemilik
// ============================================================

export type DashboardPeriodType = 'today' | 'month' | 'year' | 'custom'

export interface OwnerReport {
  period: {
    type: DashboardPeriodType
    label: string
    fromDate: string
    toDate: string
  }
  revenue: {
    total: number
    transactionCount: number
    // Rincian omzet per metode bayar (urut dari yang terbesar).
    byMethod: MethodTotalEntry[]
    // Rincian per bank, untuk metode yang lewat bank (mis. kartu/transfer).
    bankBreakdown: BankBreakdownEntry[]
  }
  expense: {
    cogsTotal: number
    // Pajak PB1 yang ditanggung warung. Ikut mengurangi laba.
    pb1BorneTotal: number
    billTotal: number
    total: number
  }
  profit: number
  reminders: ReminderCounts
}

export interface OwnerReportQuery {
  period?: DashboardPeriodType
  date?: string
  month?: string
  year?: string
  fromDate?: string
  toDate?: string
}

// ============================================================
// Bentuk data: Beranda Kasir
// ============================================================

export interface CashierTopMenu {
  menuId: number
  name: string
  qty: number
  revenue: number
}

export interface OrderTypeStat {
  count: number
  revenue: number
}

export interface CashierDashboard {
  activeShift: {
    id: number
    type: ShiftType
    openingCash: number
    createdAt: string
  } | null
  today: {
    revenue: number
    transactionCount: number
    // Rincian per metode bayar.
    byMethod: MethodTotalEntry[]
    openTransactionCount: number
    // Menu terlaris hari ini — tanpa angka modal/laba (itu khusus pemilik).
    topMenus: CashierTopMenu[]
    itemCount: number
    atv: number
    orderTypeSplit: { dineIn: OrderTypeStat; takeaway: OrderTypeStat }
  }
  reminders: ReminderCounts
}

// ============================================================
// Bentuk data: Analitik Pemilik (tab Menu / Tren / Kasir)
// ============================================================

export interface MenuPerfRow {
  menuId: number
  name: string
  category: string
  qtySold: number
  revenue: number
  cogs: number
  profit: number
  marginPct: number
}

export interface CategoryPerfRow {
  category: string
  qtySold: number
  revenue: number
  cogs: number
  profit: number
}

export interface MenuPerformance {
  topMenus: MenuPerfRow[]
  byCategory: CategoryPerfRow[]
}

export type TrendGranularity = 'hour' | 'day' | 'month'

export interface TrendBucket {
  bucket: string
  revenue: number
  txCount: number
}

export interface PeakHour {
  hour: number
  revenue: number
  txCount: number
}

export interface OwnerTrend {
  granularity: TrendGranularity
  revenueTrend: TrendBucket[]
  peakHours: PeakHour[]
}

export interface CashierPerfRow {
  cashierId: number
  cashierName: string
  shiftCount: number
  txCount: number
  revenue: number
  atv: number
}

export interface SettlementHistoryRow {
  date: string
  cashierName: string
  totalCounted: number
  totalSystem: number
  variance: number
  status: string
}

export interface OwnerStaff {
  cashierPerformance: CashierPerfRow[]
  settlementHistory: SettlementHistoryRow[]
}

// ============================================================
// Bentuk data: Beranda Pelayan
// ============================================================

export interface WaiterDashboardPortionSample {
  menuId: number
  menuName: string
  currentQty: number
  minStock: number
  suggestedRestock: number
}

export interface WaiterDashboard {
  portionStocks: {
    totalCount: number
    lowCount: number
    lowSamples: WaiterDashboardPortionSample[]
  }
  activeShiftsToday: Array<{
    id: number
    type: ShiftType
    cashierId: number
    cashierName: string
  }>
}

// ============================================================
// Fungsi yang memanggil server
// ============================================================

export const dashboardService = {
  // Laporan keuangan lengkap pemilik untuk satu periode (hari/bulan/tahun/bebas).
  getOwnerReport: async (query: OwnerReportQuery = {}): Promise<OwnerReport> => {
    const res = await api.get<ApiResponse<{ report: OwnerReport }>>('/dashboard/owner', {
      params: query,
    })
    return res.data.data.report
  },

  // Analitik pemilik: menu terlaris + laba per kategori. Diambil saat tab dibuka.
  getOwnerMenuPerformance: async (query: OwnerReportQuery = {}): Promise<MenuPerformance> => {
    const res = await api.get<ApiResponse<MenuPerformance>>('/dashboard/owner/menu-performance', {
      params: query,
    })
    return res.data.data
  },

  // Analitik pemilik: tren omzet dari waktu ke waktu + jam-jam paling ramai.
  getOwnerTrend: async (query: OwnerReportQuery = {}): Promise<OwnerTrend> => {
    const res = await api.get<ApiResponse<OwnerTrend>>('/dashboard/owner/trend', { params: query })
    return res.data.data
  },

  // Analitik pemilik: performa tiap kasir + riwayat setoran akhir hari.
  getOwnerStaff: async (query: OwnerReportQuery = {}): Promise<OwnerStaff> => {
    const res = await api.get<ApiResponse<OwnerStaff>>('/dashboard/owner/staff', { params: query })
    return res.data.data
  },

  // Ringkasan kasir: penjualan hari ini + shift yang sedang berjalan.
  getCashierDashboard: async (): Promise<CashierDashboard> => {
    const res = await api.get<ApiResponse<{ dashboard: CashierDashboard }>>('/dashboard/cashier')
    return res.data.data.dashboard
  },

  // Ringkasan pelayan: pengingat stok menipis + shift yang sedang buka.
  getWaiterDashboard: async (): Promise<WaiterDashboard> => {
    const res = await api.get<ApiResponse<{ dashboard: WaiterDashboard }>>('/dashboard/waiter')
    return res.data.data.dashboard
  },
}
