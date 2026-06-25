// Aturan pemeriksaan data menu. Sebelum data menu disimpan, isinya diperiksa
// dulu di sini: nama wajib diisi, harga tidak boleh minus, jenis stok harus
// salah satu yang dikenal, dan seterusnya. Kalau ada yang tidak sesuai, datanya
// ditolak dengan pesan yang menjelaskan bagian mana yang salah.
//
// File ini hanya berisi "aturan main"-nya, bukan proses simpannya. Proses simpan
// ada di menus.service.

import { z } from 'zod';
import { StockType } from '@prisma/client';

// ============================================================
// Aturan pilihan tambahan menu (cara lama)
// ============================================================

/// Menu yang stoknya "ikut" menu lain. Contoh: "Ayam Bakar Kecap" memakai stok
/// yang sama dengan "Ayam Bakar Merah" — keduanya menumpang ke satu stok ayam.
export const linkedSubOptionsSchema = z.object({
  stockTarget: z.string().min(1, 'stockTarget tidak boleh kosong'),
});

/// Menu "paket": satu menu yang berisi beberapa item tetap + slot pilihan.
///
/// - `fixedItems`: menu yang SELALU ada dalam paket (mis. Nasi Putih, Sayur Asem).
///   Saat paket dipesan, stok tiap item tetap ikut dikurangi kalau memang dihitung
///   stoknya; kalau tidak, cuma jadi catatan untuk dapur.
/// - `choices`: slot yang HARUS dipilih pelanggan, satu pilihan per slot. Tiap
///   pilihan punya nama yang dilihat pelanggan (`label`) + stok mana yang dikurangi
///   kalau dipilih (`stockTarget`; kosong = cuma keterangan, tidak mengurangi stok).
///
/// Contoh Paket A:
///   fixedItems: ['Nasi Putih', 'Tahu Tempe Goreng', 'Sayur Asem']
///   choices: [
///     { key: 'ayam', label: 'Pilih Ayam', options: [
///       { label: 'Paha Bakar', stockTarget: 'Paha Ayam Bakar' },
///       { label: 'Paha Goreng', stockTarget: 'Paha Ayam Goreng' },
///       { label: 'Dada Bakar', stockTarget: 'Dada Ayam Bakar' },
///       { label: 'Dada Goreng', stockTarget: 'Dada Ayam Goreng' },
///     ]},
///     { key: 'minuman', label: 'Pilih Minuman', options: [
///       { label: 'Teh Tawar', stockTarget: null },
///       { label: 'Teh Manis', stockTarget: null },
///     ]},
///   ]
export const paketChoiceOptionSchema = z.object({
  label: z.string().trim().min(1),
  stockTarget: z.string().trim().min(1).nullable(),
});

export const paketChoiceSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().min(1),
  options: z.array(paketChoiceOptionSchema).min(1, 'Minimal 1 opsi per slot pilihan'),
});

export const paketSubOptionsSchema = z.object({
  description: z.string().optional(),
  fixedItems: z.array(z.string().trim().min(1)).default([]),
  choices: z.array(paketChoiceSchema).default([]),
});

export const subOptionsSchema = z
  .union([linkedSubOptionsSchema, paketSubOptionsSchema])
  .nullable();

export type LinkedSubOptions = z.infer<typeof linkedSubOptionsSchema>;
export type PaketSubOptions = z.infer<typeof paketSubOptionsSchema>;
export type SubOptions = z.infer<typeof subOptionsSchema>;

// ============================================================
// Aturan isian menu (cara lama)
// ============================================================

// Potongan-potongan aturan yang dipakai berulang: nama & kategori wajib diisi,
// harga tidak boleh minus, jenis stok harus yang dikenal, dst.
const nameField = z.string().trim().min(1, 'Nama menu wajib diisi').max(100);
const categoryField = z.string().trim().min(1, 'Kategori wajib diisi').max(50);
const priceField = z.number().nonnegative('Harga tidak boleh negatif');
const stockTypeField = z.nativeEnum(StockType, {
  errorMap: () => ({ message: 'stockType harus portion, linked, atau nonStock' }),
});
const minStockField = z.number().int().nonnegative().optional();
const imageUrlField = z.string().trim().max(255).nullable().optional();

export const createMenuSchema = z
  .object({
    name: nameField,
    category: categoryField,
    price: priceField,
    stockType: stockTypeField,
    minStock: minStockField,
    imageUrl: imageUrlField,
    subOptions: subOptionsSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.stockType === StockType.linked) {
      const so = data.subOptions;
      const isLinkedShape =
        so !== null && so !== undefined && 'stockTarget' in so && !('options' in so);
      if (!isLinkedShape) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subOptions'],
          message: 'Menu linked wajib punya subOptions.stockTarget',
        });
      }
    }
    if (data.stockType === StockType.portion && (data.minStock === undefined || data.minStock < 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minStock'],
        message: 'Menu stockType=portion wajib punya minStock (>= 0)',
      });
    }
  });

export const updateMenuSchema = z
  .object({
    name: nameField.optional(),
    category: categoryField.optional(),
    price: priceField.optional(),
    stockType: stockTypeField.optional(),
    minStock: minStockField,
    imageUrl: imageUrlField,
    subOptions: subOptionsSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Minimal satu field harus diisi untuk update',
  });

export const listQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  // Untuk pemilik: kalau "true", tampilkan SEMUA menu — termasuk SKU stok yang
  // biasanya disembunyikan dari kasir (mis. "Paha Ayam Bakar"). Default-nya hanya
  // menampilkan menu yang memang muncul di kasir. Saringan ini terpisah dari
  // saringan "hanya yang aktif".
  includeHidden: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  category: z.string().trim().min(1).optional(),
  includeStock: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  // Kalau "true", tiap menu ikut membawa angka penjualannya (total porsi yang
  // pernah terjual dari pesanan yang sudah dibayar). Dipakai layar kasir untuk
  // mengurutkan menu terlaris.
  includePopularity: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type CreateMenuInput = z.infer<typeof createMenuSchema>;
export type UpdateMenuInput = z.infer<typeof updateMenuSchema>;
export type ListMenuQuery = z.infer<typeof listQuerySchema>;

// ============================================================
// Aturan isian menu lengkap (varian & paket) — INI YANG DIPAKAI SEKARANG
// ============================================================
//
// Bentuk data inilah yang dipakai saat menyimpan menu lewat upsertMenu.
//   - Menu varian: punya kelompok pilihan + daftar varian (tiap varian =
//     satu kombinasi pilihan dengan harganya sendiri + stok tujuan opsional).
//   - Menu paket : punya daftar komponen (item tetap atau slot pilihan).
//
// Pada varian, "optionLabels" itu pasangan { nama kelompok -> nama pilihan }, dan
// HANYA mencakup kelompok yang ikut membentuk varian. Kelompok yang sekadar
// preferensi (mis. tingkat kepedasan) tidak ikut di sini.

export const optionSchema = z.object({
  label: z.string().trim().min(1),
  displayOrder: z.number().int().default(0),
});

export const optionGroupSchema = z.object({
  name: z.string().trim().min(1),
  affectsVariant: z.boolean().default(true),
  displayOrder: z.number().int().default(0),
  options: z.array(optionSchema).min(1),
});

export const variantSchema = z.object({
  // Pasangan { nama kelompok -> nama pilihan } yang menyusun varian ini
  // (mis. { "Bagian": "Dada", "Masakan": "Bakar" }).
  optionLabels: z.record(z.string(), z.string()).default({}),
  label: z.string().trim().min(1),
  price: z.number().nonnegative(),
  stockTargetMenuId: z.number().int().positive().nullable().default(null),
  costSourceMenuId: z.number().int().positive().nullable().default(null),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().default(0),
});

export const paketComponentSchema = z.object({
  kind: z.enum(['fixed', 'choice']),
  label: z.string().trim().min(1),
  qty: z.number().int().min(1).default(1),
  displayOrder: z.number().int().default(0),
  targetMenuId: z.number().int().positive().nullable().default(null),
  targetVariantId: z.number().int().positive().nullable().default(null),
  choiceOptions: z
    .array(
      z.object({
        label: z.string().trim().min(1),
        targetMenuId: z.number().int().positive().nullable().default(null),
        targetVariantId: z.number().int().positive().nullable().default(null),
        upcharge: z.number().nonnegative().default(0),
      }),
    )
    .default([]),
});

export const menuUpsertSchema = z
  .object({
    name: z.string().trim().min(1),
    category: z.string().trim().min(1),
    price: z.number().nonnegative(),
    imageUrl: z.string().nullable().optional(),
    kind: z.enum(['simple', 'variant', 'paket']).default('simple'),
    posVisible: z.boolean().default(true),
    stockType: z.enum(['portion', 'linked', 'nonStock']).default('nonStock'),
    minStock: z.number().int().nullable().optional(),
    cost: z.number().nonnegative().nullable().optional(),
    optionGroups: z.array(optionGroupSchema).default([]),
    variants: z.array(variantSchema).default([]),
    paketComponents: z.array(paketComponentSchema).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'variant' && data.variants.length === 0)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: 'Menu varian wajib punya minimal 1 varian',
      });
    if (data.kind === 'paket' && data.paketComponents.length === 0)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['paketComponents'],
        message: 'Paket wajib punya minimal 1 komponen',
      });
    if (data.kind !== 'variant' && data.variants.length > 0)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: 'Hanya menu kind=variant boleh punya varian',
      });
  });

export type MenuUpsertInput = z.infer<typeof menuUpsertSchema>;
