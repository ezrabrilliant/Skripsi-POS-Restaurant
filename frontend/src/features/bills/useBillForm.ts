// Controller untuk form tambah/edit Tagihan (BillFormModal). Menyimpan isi form +
// mengirim ke server. Dipisah supaya modal-nya cukup menampilkan.

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { billService, type CreateBillPayload } from '@/services/billService'
import type { Bill } from '@/types'
import { useToast } from '@/design-system/hooks/useToast'

export function useBillForm(existing: Bill | null, defaultMonth: string, onSuccess: () => void) {
  const toast = useToast()

  // Isi form. Saat edit → diisi dari tagihan lama; saat tambah → bulan default + kategori listrik.
  const [form, setForm] = useState<CreateBillPayload>({
    month: existing?.month ?? defaultMonth,
    category: existing?.category ?? 'listrik',
    amount: existing?.amount ?? 0,
    note: existing?.note ?? '',
  })

  // [createBill / updateBill]  detail: docs/penjelasan-kode/QUERY-DATABASE.md
  //   INSERT INTO bills (month, category, amount, note, user_id) VALUES (...);                       -- tambah
  //   UPDATE bills SET month=:bulan, category=:kategori, amount=:jumlah, note=:catatan WHERE id=:id;  -- edit
  const mutation = useMutation({
    mutationFn: () => (existing ? billService.update(existing.id, form) : billService.create(form)),
    onSuccess: () => {
      toast.success(existing ? 'Tagihan diperbarui' : 'Tagihan dicatat')
      onSuccess()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return {
    form,
    setForm,
    submit: () => mutation.mutate(),
    isSaving: mutation.isPending,
    // Tombol simpan aktif hanya kalau jumlah > 0.
    canSave: form.amount > 0,
  }
}
