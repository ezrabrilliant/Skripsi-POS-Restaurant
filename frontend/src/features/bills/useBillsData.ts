// ============================================================
// useBillsData — "otak" halaman Tagihan Operasional
// ============================================================
// Halaman BillsPage cukup memanggil useBillsData() lalu menampilkan. Semua urusan
// "ambil tagihan bulan ini + hapus + pilih bulan + buka form" ada di sini.
//
// Bagian-bagiannya (cari "BAGIAN ..."):
//   BAGIAN 1 — Ingatan layar (bulan yang dipilih + form buka/tutup)
//   BAGIAN 2 — Ambil data (tagihan bulan terpilih)
//   BAGIAN 3 — Hitungan turunan (total bulan)
//   BAGIAN 4 — Aksi (hapus tagihan + sukses simpan form)
//   BAGIAN 5 — Kirim semua ke tampilan
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { billService } from '@/services/billService'
import { BILL_CATEGORY_LABEL } from '@/types'
import type { Bill } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'

// Bulan ini dalam format 'YYYY-MM' (dipakai input <input type="month">).
function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function useBillsData() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()

  // ============================================================
  // BAGIAN 1 — Ingatan layar
  // ============================================================
  const [monthFilter, setMonthFilter] = useState(currentMonth)
  // Form tagihan: null = tertutup. { existing: null } = tambah baru. { existing: bill } = edit.
  const [showForm, setShowForm] = useState<{ existing: Bill | null } | null>(null)

  const openCreate = () => setShowForm({ existing: null })
  const openEdit = (bill: Bill) => setShowForm({ existing: bill })
  const closeForm = () => setShowForm(null)

  // ============================================================
  // BAGIAN 2 — Ambil data
  // ============================================================
  // [bills.service.ts listBills]
  //   SELECT b.*, u.name AS user_name FROM bills b JOIN users u ON u.id = b.user_id
  //   WHERE b.month = :bulan ORDER BY b.month DESC, b.category ASC;
  const { data: bills = [], isLoading } = useQuery({
    queryKey: ['bills', monthFilter],
    queryFn: () => billService.list({ month: monthFilter }),
  })

  // ============================================================
  // BAGIAN 3 — Hitungan turunan
  // ============================================================
  const totalMonth = bills.reduce((sum, bill) => sum + bill.amount, 0)

  // ============================================================
  // BAGIAN 4 — Aksi
  // ============================================================
  // [deleteBill] (hard delete) DELETE FROM bills WHERE id = :id;
  const deleteMutation = useMutation({
    mutationFn: (id: number) => billService.delete(id),
    onSuccess: () => {
      toast.success('Tagihan dihapus')
      queryClient.invalidateQueries({ queryKey: ['bills'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleDelete = async (bill: Bill) => {
    const confirmed = await confirm({
      title: 'Hapus tagihan?',
      description: `${BILL_CATEGORY_LABEL[bill.category]} ${bill.month} sebesar ${formatCurrency(bill.amount)}.`,
      confirmText: 'Ya, Hapus',
      tone: 'danger',
    })
    if (!confirmed) {
      return
    }
    deleteMutation.mutate(bill.id)
  }

  // Dipanggil setelah form sukses simpan: tutup form + muat ulang daftar.
  const handleFormSuccess = () => {
    setShowForm(null)
    queryClient.invalidateQueries({ queryKey: ['bills'] })
  }

  // ============================================================
  // BAGIAN 5 — Kirim semua ke tampilan
  // ============================================================
  return {
    bills,
    isLoading,
    totalMonth,
    monthFilter,
    setMonthFilter,
    showForm,
    openCreate,
    openEdit,
    closeForm,
    handleDelete,
    handleFormSuccess,
  }
}
