// Daftar alamat (URL) untuk menu. File ini cuma menyambungkan tiap alamat ke
// fungsi yang menanganinya, sekaligus mengatur siapa yang boleh mengaksesnya:
//   - Melihat daftar/rincian menu -> boleh siapa saja (semua butuh lihat menu).
//   - Menambah/mengubah/menyembunyikan menu -> hanya pemilik (owner).

import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate, authenticateOptional } from '../../middleware/auth';
import { requireRole } from '../../middleware/requireRole';
import {
  handleList,
  handleDetail,
  handleCreate,
  handleUpdate,
  handleDeactivate,
  handleReactivate,
  handleCostHistory,
} from './menus.controller';
import { uploadMiddleware, handleUploadImage } from './menus.upload';

const router = Router();

// Melihat menu: boleh tanpa login. Kalau yang membuka pemilik (token dikenali),
// harga modal ikut dikirim; kalau bukan, modal disembunyikan.
router.get('/', authenticateOptional, handleList);
router.get('/:id', authenticateOptional, handleDetail);

// Riwayat modal: khusus pemilik. Alamatnya sengaja dibedakan dari '/:id' biasa
// supaya tidak tertukar.
router.get('/:id/cost-history', authenticate, requireRole(UserRole.owner), handleCostHistory);

// Mengubah data menu: semuanya khusus pemilik (harus login + peran owner).
router.post(
  '/upload-image',
  authenticate,
  requireRole(UserRole.owner),
  uploadMiddleware,
  handleUploadImage,
);
router.post('/', authenticate, requireRole(UserRole.owner), handleCreate);
router.put('/:id', authenticate, requireRole(UserRole.owner), handleUpdate);
router.delete('/:id', authenticate, requireRole(UserRole.owner), handleDeactivate);
router.post('/:id/reactivate', authenticate, requireRole(UserRole.owner), handleReactivate);

export default router;
