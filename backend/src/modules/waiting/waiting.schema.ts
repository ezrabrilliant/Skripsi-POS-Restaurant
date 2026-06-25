// Zod schema modul waiting (daftar tunggu meja).
// Validasi input: tambah antrian + dudukkan ke meja.

import { z } from 'zod';

export const createWaitingSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi').max(40),
  partySize: z.number().int().min(1, 'Jumlah orang minimal 1').max(99),
  note: z.string().trim().max(255).optional(),
});

export const seatWaitingSchema = z.object({
  tableNumber: z.number().int().min(1, 'Nomor meja tidak valid').max(99),
});

export type CreateWaitingInput = z.infer<typeof createWaitingSchema>;
export type SeatWaitingInput = z.infer<typeof seatWaitingSchema>;
