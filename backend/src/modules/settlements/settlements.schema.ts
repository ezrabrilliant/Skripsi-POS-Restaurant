// Zod schema untuk modul settlements.
// REV 2.6: ganti 6 field actualXxx fixed dengan `counts: Record<string, number>`
// dinamis per payment method code. Persistence pakai settlement_method_counts
// child table (lihat Phase 6 plan).

import { z } from 'zod';
import { SettlementStatus } from '@prisma/client';

// Phase 3 (shift-redesign): settlement = whole business day, keyed by `date`
// (YYYY-MM-DD), bukan satu shiftId. Preview & create sama-sama pakai date.
export const previewQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format date harus YYYY-MM-DD'),
});

// Nominal uang per metode: bilangan bulat 0..1 miliar. Batas atas mencegah salah ketik
// nominal raksasa sekaligus aman dari overflow kolom Int (batas ≈ 2,1 miliar) di database.
const countValueSchema = z.number().int().nonnegative().max(1_000_000_000);

// counts dinamis per method code. Keys harus match format payment_methods.code
// (snake_case lowercase). Empty record diijinkan (settle hari tanpa transaksi
// atau semua method 0).
export const createSettlementSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format date harus YYYY-MM-DD'),
  counts: z.record(z.string(), countValueSchema),
});

// Owner edit setoran: hanya kirim hasil hitung uang fisik baru per metode.
// Sisi system (penjualan) tidak ikut diubah. Keys = payment_methods.code.
export const updateSettlementSchema = z.object({
  counts: z.record(z.string(), countValueSchema),
});

export const listSettlementsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  cashierId: z.coerce.number().int().positive().optional(),
  status: z.nativeEnum(SettlementStatus).optional(),
});

export type CreateSettlementInput = z.infer<typeof createSettlementSchema>;
export type UpdateSettlementInput = z.infer<typeof updateSettlementSchema>;
export type ListSettlementsQuery = z.infer<typeof listSettlementsQuerySchema>;
