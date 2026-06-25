// ============================================================
// userService — "loket" untuk daftar Pegawai (data master)
// ============================================================
//
// Loket yang mengurus data pegawai: pemilik, kasir, dan pelayan. Dipakai pemilik
// untuk menambah, mengubah, atau menonaktifkan akun pegawai. PIN tidak pernah
// ikut dikirim balik oleh server (demi keamanan).
//
// Isi file:
//   getAllUsers — daftar semua pegawai
//   getUserById — detail satu pegawai
//   createUser  — tambah pegawai baru
//   updateUser  — ubah data pegawai
//   deleteUser  — nonaktifkan pegawai

import api from '@/lib/api'
import type { User, UserRole, ApiResponse } from '@/types'

export interface CreateUserData {
  name: string
  pin: string
  role: UserRole
  isActive?: boolean
}

export interface UpdateUserData {
  name?: string
  pin?: string
  role?: UserRole
  isActive?: boolean
}

export const userService = {
  // Daftar semua pegawai.
  getAllUsers: async (): Promise<User[]> => {
    const res = await api.get<ApiResponse<{ users: User[] }>>('/users')
    return res.data.data.users
  },

  // Detail satu pegawai.
  getUserById: async (id: number): Promise<User> => {
    const res = await api.get<ApiResponse<{ user: User }>>(`/users/${id}`)
    return res.data.data.user
  },

  // Tambah pegawai baru (nama + PIN + peran).
  createUser: async (data: CreateUserData): Promise<User> => {
    const res = await api.post<ApiResponse<{ user: User }>>('/users', data)
    return res.data.data.user
  },

  // Ubah data pegawai (nama, PIN, peran, atau status aktif).
  updateUser: async (id: number, data: UpdateUserData): Promise<User> => {
    const res = await api.put<ApiResponse<{ user: User }>>(`/users/${id}`, data)
    return res.data.data.user
  },

  // Nonaktifkan pegawai.
  deleteUser: async (id: number): Promise<void> => {
    await api.delete(`/users/${id}`)
  },
}
