// ============================================================
// useUsersData — "otak" halaman Manajemen User
// ============================================================
// Halaman UsersPage cukup memanggil useUsersData() lalu menampilkan. Semua urusan
// "ambil data + tambah/edit/nonaktifkan user + isi form" dikumpulkan di sini supaya
// View (JSX) tinggal merakit tampilan — pola sama seperti usePosData/useHistoryData.
//
// Bagian-bagiannya (cari tulisan "BAGIAN ..."):
//   BAGIAN 1 — Ingatan layar (modal buka/tutup + isi form)
//   BAGIAN 2 — Ambil data dari server (daftar user)
//   BAGIAN 3 — Kelompokkan + hitungan turunan
//   BAGIAN 4 — Simpan perubahan (tambah / edit / nonaktifkan)
//   BAGIAN 5 — Apa yang terjadi saat tombol diklik
//   BAGIAN 6 — Kirim semua ke tampilan
//
// Query DB tiap bagian (detail lengkap): docs/penjelasan-kode/QUERY-DATABASE.md

import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { userService } from '@/services'
import { useAuthStore } from '@/stores/authStore'
import type { User as UserType, UserRole } from '@/types'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'

// Isi form tambah/edit user.
export type UserFormData = {
  name: string
  pin: string
  role: UserRole
  isActive: boolean
}

const initialFormData: UserFormData = {
  name: '',
  pin: '',
  role: 'cashier',
  isActive: true,
}

export function useUsersData() {
  const toast = useToast()
  const confirm = useConfirm()
  const queryClient = useQueryClient()
  const { user: currentUser, setUser } = useAuthStore()

  // ============================================================
  // BAGIAN 1 — Ingatan layar (modal + isi form)
  // ============================================================
  const [isModalOpen, setIsModalOpen] = useState(false)
  // User yang sedang diedit. null = sedang menambah user baru.
  const [editingUser, setEditingUser] = useState<UserType | null>(null)
  const [formData, setFormData] = useState<UserFormData>(initialFormData)

  // ============================================================
  // BAGIAN 2 — Ambil data dari server
  // ============================================================
  // [users.service.ts listUsers]  SELECT id, name, role, is_active FROM users ORDER BY role ASC, name ASC;  (pin tidak dikirim ke frontend)
  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: userService.getAllUsers,
  })

  // ============================================================
  // BAGIAN 3 — Kelompokkan + hitungan turunan
  // ============================================================
  const owners = users.filter((user) => user.role === 'owner')
  const staff = users.filter((user) => user.role === 'cashier' || user.role === 'waiter')
  // Apakah yang diedit adalah akun yang sedang login? (role-nya dikunci kalau ya.)
  const isSelfEdit = editingUser?.id === currentUser?.id

  // ============================================================
  // BAGIAN 4 — Simpan perubahan ke server
  // ============================================================
  // [createUser] INSERT INTO users (name, pin, role, is_active) VALUES (:nama, :pin, :role, 1);
  const createMutation = useMutation({
    mutationFn: userService.createUser,
    onSuccess: () => {
      toast.success('User berhasil ditambahkan')
      queryClient.invalidateQueries({ queryKey: ['users'] })
      closeModal()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // [updateUser] UPDATE users SET name=:nama, role=:role, is_active=:aktif [, pin=:pin] WHERE id=:id;
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<UserFormData> }) =>
      userService.updateUser(id, data),
    onSuccess: (updated) => {
      toast.success('User berhasil diupdate')
      queryClient.invalidateQueries({ queryKey: ['users'] })
      // Kalau yang diedit akun sendiri, segarkan juga info login di layar.
      if (updated.id === currentUser?.id) {
        setUser(updated)
      }
      closeModal()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // [deactivateUser] (soft delete) UPDATE users SET is_active = 0 WHERE id = :id;
  const deleteMutation = useMutation({
    mutationFn: userService.deleteUser,
    onSuccess: () => {
      toast.success('User dinonaktifkan')
      queryClient.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  // ============================================================
  // BAGIAN 5 — Apa yang terjadi saat tombol diklik
  // ============================================================
  const openCreateModal = () => {
    setEditingUser(null)
    setFormData(initialFormData)
    setIsModalOpen(true)
  }

  const openEditModal = (user: UserType) => {
    setEditingUser(user)
    // PIN dikosongkan saat edit: hanya diisi kalau memang mau diganti.
    setFormData({
      name: user.name,
      pin: '',
      role: user.role,
      isActive: user.isActive,
    })
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    setEditingUser(null)
    setFormData(initialFormData)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    // Backend wajib PIN tepat 6 digit. Tambah user: wajib. Edit: boleh kosong (tidak
    // diubah), tapi kalau diisi tetap wajib 6 digit.
    if (!editingUser && formData.pin.length !== 6) {
      toast.error('PIN harus 6 digit angka')
      return
    }
    if (editingUser && formData.pin && formData.pin.length !== 6) {
      toast.error('PIN harus 6 digit angka')
      return
    }
    if (editingUser) {
      const updateData: Partial<UserFormData> = {
        name: formData.name,
        role: formData.role,
        isActive: formData.isActive,
      }
      if (formData.pin) {
        updateData.pin = formData.pin
      }
      updateMutation.mutate({ id: editingUser.id, data: updateData })
    } else {
      createMutation.mutate(formData)
    }
  }

  const handleDelete = async (user: UserType) => {
    if (user.id === currentUser?.id) {
      toast.error('Tidak dapat menonaktifkan akun sendiri')
      return
    }
    const confirmed = await confirm({
      title: `Nonaktifkan user "${user.name}"?`,
      description: 'Akun dinonaktifkan (tidak bisa login). Bisa diaktifkan lagi nanti lewat Edit.',
      confirmText: 'Ya, Nonaktifkan',
      tone: 'danger',
    })
    if (!confirmed) {
      return
    }
    deleteMutation.mutate(user.id)
  }

  // ============================================================
  // BAGIAN 6 — Kirim semua ke tampilan
  // ============================================================
  return {
    // data
    isLoading,
    owners,
    staff,
    currentUserId: currentUser?.id,
    // modal + form
    isModalOpen,
    editingUser,
    isSelfEdit,
    formData,
    setFormData,
    openCreateModal,
    openEditModal,
    closeModal,
    // aksi
    handleSubmit,
    handleDelete,
    isSaving: createMutation.isPending || updateMutation.isPending,
  }
}
