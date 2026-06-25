// "Otak" halaman Stok (porsi). Semua urusan DATA ada di sini: mengambil daftar stok,
// riwayat per item, dan semua aksi (restock pagi, opname, barang masuk, tandai habis)
// beserta penyegaran cache-nya. View (PortionStockTab / StockPage) tinggal memanggil
// useStockData() lalu menampilkan + memanggil aksinya — tidak menyentuh server langsung.
//
// Beda dengan hooks/useStock.ts: yang itu untuk halaman KASIR (menghitung sisa stok saat
// memesan). Yang ini untuk halaman STOK (mengelola stok: restock/opname/dll).
//
// Hitungan murni (ringkasan & validasi) ada di lib/stockOpname.ts; hook ini cuma
// menyambungkan data ke fungsi-fungsi itu.
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { portionService } from '@/services/portionService'
import { queryKeys } from '@/lib/queryKeys'
import { countLowStock, countStockTypes, onlyPortionStocks } from '@/lib/stockOpname'
import { PORTION_REASON_LABEL } from '@/types'
import { useToast } from '@/design-system/hooks/useToast'
import type { HistoryMovement } from '@/components/stock/StockHistorySheet'
import type {
  RestockMorningPayload,
  EmergencyInPayload,
  OpnamePayload,
} from '@/services/portionService'

export function useStockData() {
  const queryClient = useQueryClient()
  const toast = useToast()

  // Daftar semua stok porsi. 'always' memaksa ambil ulang tiap halaman dibuka karena
  // stok ikut berubah saat penjualan/void di Kasir (yang TIDAK menyegarkan key ini).
  // [portion.service.ts listPortionStocks]
  //   SELECT m.id, m.name, m.category, m.stock_type, ps.current_qty, ps.min_stock
  //   FROM menus m
  //   LEFT JOIN portion_stocks ps ON ps.menu_id = m.id
  //   ORDER BY m.category ASC, m.name ASC;
  //   -- kolom "Terakhir di-stok" = movement manual terbaru per menu:
  //   SELECT menu_id, MAX(created_at) FROM portion_movements
  //   WHERE reason IN ('restock_morning','restock_emergency','manual_adjust') GROUP BY menu_id;
  const { data: stocks = [], isLoading } = useQuery({
    queryKey: queryKeys.portionStocks,
    queryFn: () => portionService.list(),
    refetchOnMount: 'always',
  })

  // Ringkasan untuk header & badge (hitungannya di lib, hook cuma menyalurkan data).
  const lowCount = countLowStock(stocks)
  const typeCounts = countStockTypes(stocks)
  // Hanya menu yang stoknya dilacak — modal Restock/Opname cuma boleh isi item ini.
  const portionStocks = onlyPortionStocks(stocks)

  // Satu tempat untuk menyegarkan SEMUA tampilan yang ikut berubah saat stok berubah
  // (restock/opname/barang-masuk/tandai-habis). Tidak cuma halaman ini, tapi juga:
  //   - Kasir/POS (menusPos): biar menu tak salah tampil "habis" setelah stok naik.
  //   - Beranda Kasir & Waiter: kartu ringkasan "stok rendah" ikut akurat.
  // Halaman yang sedang tertutup hanya ditandai basi (diambil ulang saat dibuka), jadi
  // ini murah dan tidak memicu permintaan berlebih.
  const refreshStocks = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.portionStocks })
    queryClient.invalidateQueries({ queryKey: queryKeys.menusPos })
    queryClient.invalidateQueries({ queryKey: queryKeys.cashierDashboard })
    queryClient.invalidateQueries({ queryKey: queryKeys.waiterDashboard })
    // Riwayat per item juga bertambah satu baris (mis. "Barang Masuk") → segarkan semua
    // detail riwayat. Prefix ['portionStock'] mencakup ['portionStock', <menuId>] untuk
    // tiap item, dan TIDAK menyentuh ['portionStocks'] (daftar, beda key).
    queryClient.invalidateQueries({ queryKey: queryKeys.portionStockDetailAll })
  }

  // --- Riwayat per item (drawer) ---
  // Dibuka lewat openHistory(menuId); query baru jalan setelah ada menu yang dipilih.
  // [portion.service.ts getPortionStockDetail]
  //   SELECT * FROM portion_stocks WHERE menu_id = :id;
  //   -- riwayat pergerakan stok (+ nama pencatat):
  //   SELECT pm.*, u.name AS user_name FROM portion_movements pm JOIN users u ON u.id = pm.user_id
  //   WHERE pm.menu_id = :id ORDER BY pm.created_at DESC LIMIT :n;
  const [historyMenuId, setHistoryMenuId] = useState<number | null>(null)
  const { data: historyDetail, isLoading: historyLoading } = useQuery({
    queryKey: queryKeys.portionStockDetail(historyMenuId ?? 0),
    queryFn: () => portionService.detail(historyMenuId!),
    enabled: historyMenuId != null,
  })
  const historyMovements: HistoryMovement[] = (historyDetail?.recentMovements ?? []).map(
    (movement) => ({
      id: movement.id,
      reasonLabel: PORTION_REASON_LABEL[movement.reason],
      delta: movement.delta,
      qtyBefore: movement.qtyBefore,
      qtyAfter: movement.qtyAfter,
      note: movement.note,
      userName: movement.userName,
      createdAt: movement.createdAt,
      sourceLabel: movement.transactionId != null ? `Transaksi #${movement.transactionId}` : null,
    }),
  )

  // --- Aksi stok ---
  // Tiap aksi: panggil server → kalau sukses, beri toast + segarkan daftar; kalau gagal,
  // tampilkan pesan errornya. View tinggal memanggil fungsinya + membaca flag "...Pending".

  // [markHabis] UPDATE portion_stocks SET current_qty = 0 WHERE menu_id = :id;  + INSERT portion_movements (reason 'manual_adjust').  detail: QUERY-DATABASE.md
  const markHabisMutation = useMutation({
    mutationFn: (menuId: number) => portionService.markHabis(menuId),
    onSuccess: () => {
      toast.success('Item ditandai habis')
      refreshStocks()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // [restockMorning] per item: UPDATE portion_stocks SET current_qty = current_qty + :qty;  + INSERT portion_movements (reason 'restock_morning').
  const restockMutation = useMutation({
    mutationFn: (payload: RestockMorningPayload) => portionService.restockMorning(payload),
    onSuccess: () => {
      toast.success('Restock pagi berhasil')
      refreshStocks()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // [opname] kalau ada selisih: UPDATE portion_stocks SET current_qty = :qty_fisik;  + INSERT portion_movements (reason 'manual_adjust').
  const opnameMutation = useMutation({
    mutationFn: (payload: OpnamePayload) => portionService.opname(payload),
    onSuccess: () => {
      toast.success('Opname berhasil')
      refreshStocks()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // [emergencyIn] UPDATE portion_stocks SET current_qty = current_qty + :qty;  + INSERT portion_movements (reason 'restock_emergency').
  const emergencyMutation = useMutation({
    mutationFn: (payload: EmergencyInPayload) => portionService.emergencyIn(payload),
    onSuccess: () => {
      toast.success('Barang masuk berhasil dicatat')
      refreshStocks()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return {
    // Data + ringkasan
    stocks,
    isLoading,
    lowCount,
    typeCounts,
    portionStocks,

    // Riwayat per item
    historyMenuId,
    historyDetail,
    historyLoading,
    historyMovements,
    openHistory: (menuId: number) => setHistoryMenuId(menuId),
    closeHistory: () => setHistoryMenuId(null),

    // Aksi (kembalikan promise mutateAsync supaya modal bisa menutup setelah sukses)
    markHabis: (menuId: number) => markHabisMutation.mutate(menuId),
    markHabisPending: markHabisMutation.isPending,
    restock: (payload: RestockMorningPayload) => restockMutation.mutateAsync(payload),
    restockPending: restockMutation.isPending,
    opname: (payload: OpnamePayload) => opnameMutation.mutateAsync(payload),
    opnamePending: opnameMutation.isPending,
    emergencyIn: (payload: EmergencyInPayload) => emergencyMutation.mutateAsync(payload),
    emergencyPending: emergencyMutation.isPending,
  }
}
