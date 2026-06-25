// Penghubung halaman menu. Tugasnya menerima permintaan dari layar, memeriksa
// isi permintaannya, lalu meminta bagian "menus.service" mengerjakan dan
// mengirim kembali hasilnya ke layar.

import type { Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { asyncHandler } from '../../utils/asyncHandler';
import { sendSuccess } from '../../utils/response';
import { parseId } from '../../utils/parseId';
import { unauthorized } from '../../utils/errors';
import { menuUpsertSchema, listQuerySchema } from './menus.schema';
import * as menusService from './menus.service';

// Mengambil daftar menu untuk ditampilkan di layar.
export const handleList = asyncHandler(async (req: Request, res: Response) => {
  const query = listQuerySchema.parse(req.query);
  // Harga modal hanya ikut dikirim kalau yang membuka halaman adalah pemilik (owner).
  const includeCost = req.user?.role === UserRole.owner;
  const menus = await menusService.listMenus(query, includeCost);
  // Mengembalikan: daftar menu ke layar.
  sendSuccess(res, { menus }, 'Daftar menu');
});

// Mengambil rincian satu menu.
export const handleDetail = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  // Harga modal hanya ikut dikirim kalau yang membuka adalah pemilik (owner).
  const includeCost = req.user?.role === UserRole.owner;
  const menu = await menusService.getMenuDetail(id, includeCost);
  // Mengembalikan: rincian satu menu ke layar.
  sendSuccess(res, { menu }, 'Detail menu');
});

// Membuat menu baru.
export const handleCreate = asyncHandler(async (req: Request, res: Response) => {
  // Harus sudah login dulu; kalau belum, permintaannya ditolak.
  if (!req.user) throw unauthorized();
  const input = menuUpsertSchema.parse(req.body);
  const menu = await menusService.upsertMenu(null, input, req.user.id);
  // Mengembalikan: menu yang baru dibuat ke layar (status 201 = berhasil dibuat).
  sendSuccess(res, { menu }, 'Menu berhasil dibuat', 201);
});

// Memperbarui menu yang sudah ada.
export const handleUpdate = asyncHandler(async (req: Request, res: Response) => {
  // Harus sudah login dulu; kalau belum, permintaannya ditolak.
  if (!req.user) throw unauthorized();
  const id = parseId(req.params.id);
  const input = menuUpsertSchema.parse(req.body);
  const menu = await menusService.upsertMenu(id, input, req.user.id);
  // Mengembalikan: menu yang sudah diperbarui ke layar.
  sendSuccess(res, { menu }, 'Menu berhasil diperbarui');
});

// Mengambil riwayat perubahan harga modal sebuah menu.
export const handleCostHistory = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  const movements = await menusService.getCostHistory(id);
  // Mengembalikan: daftar riwayat perubahan modal ke layar.
  sendSuccess(res, { movements }, 'Riwayat modal menu');
});

// Menonaktifkan menu (disembunyikan dari kasir, tetapi datanya tidak dihapus).
export const handleDeactivate = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  const menu = await menusService.deactivateMenu(id);
  // Mengembalikan: menu yang sudah dinonaktifkan ke layar.
  sendSuccess(res, { menu }, 'Menu berhasil dinonaktifkan');
});

// Mengaktifkan kembali menu yang sebelumnya dinonaktifkan.
export const handleReactivate = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  const menu = await menusService.reactivateMenu(id);
  // Mengembalikan: menu yang sudah diaktifkan kembali ke layar.
  sendSuccess(res, { menu }, 'Menu berhasil diaktifkan kembali');
});
