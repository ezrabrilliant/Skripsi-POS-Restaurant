// ============================================================
// authService — "loket" untuk masuk (login) dan cek sesi
// ============================================================
//
// Loket yang mengurus pegawai masuk ke aplikasi. Saat halaman Login mengirim
// nama + PIN, loket ini menyerahkannya ke server. Kalau cocok, server memberi
// "tiket masuk" (token) yang lalu dipakai di semua permintaan berikutnya.
//
// Isi file:
//   login — kirim nama + PIN, dapat data pegawai + tiket masuk
//   me    — tanya "tiket ini punya siapa?", untuk memastikan sesi masih hidup

import api from '@/lib/api'
import type { User, ApiResponse } from '@/types'

export interface LoginPayload {
  name: string
  pin: string
}

export interface LoginResponse {
  user: User
  token: string
}

export const authService = {
  // Masuk pakai nama + PIN 6 digit. Server mencari pegawai yang cocok lalu
  // menerbitkan tiket masuk (token).
  login: async (payload: LoginPayload): Promise<LoginResponse> => {
    const res = await api.post<ApiResponse<LoginResponse>>('/auth/login', payload)
    return res.data.data
  },

  // Ambil data pemilik tiket yang sedang dipakai. Dipakai untuk memastikan sesi
  // masih berlaku (mis. saat aplikasi dibuka ulang).
  me: async (): Promise<User> => {
    const res = await api.get<ApiResponse<{ user: User }>>('/auth/me')
    return res.data.data.user
  },
}
