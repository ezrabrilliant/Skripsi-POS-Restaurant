// Routes modul transactions. Permission:
//   Mencatat & mengubah pesanan = semua role. HAPUS item + batalkan = waiter/owner
//   (kasir tidak boleh menghapus/membatalkan). Pembayaran = owner + kasir.
//   - GET /                               -> semua authenticated
//   - GET /:id                            -> semua authenticated
//   - GET /table/:tableNumber             -> semua authenticated
//   - POST /                              -> semua authenticated (catat order baru)
//   - POST /:id/items                     -> semua authenticated (tambah item)
//   - PATCH /:id/items/:itemId            -> semua authenticated (edit qty/notes)
//   - PATCH /:id/items/:itemId/variant    -> semua authenticated (ubah varian/paket)
//   - DELETE /:id/items/:itemId           -> waiter + owner (hapus item; kasir tidak boleh)
//   - POST /:id/payments                  -> owner + cashier (add payment slice)
//   - DELETE /:id/payments/:paymentId     -> owner + cashier (remove slice)
//   - POST /:id/void                      -> izin tergantung status (dicek di service):
//                                            order belum dibayar = waiter/owner, sudah dibayar = owner
//   - POST /merge                         -> owner + cashier (combine tables saat bayar)
//   - POST /:id/unmerge                   -> owner + cashier (undo combine, target belum bayar)

import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/requireRole';
import {
  handleCreate,
  handleAddItems,
  handleDeleteItem,
  handleUpdateItem,
  handleChangeItemVariant,
  handleAddPayment,
  handleRemovePayment,
  handleVoid,
  handleDetail,
  handleList,
  handleListByTable,
  handleMerge,
  handleUnmerge,
} from './transactions.controller';

const router = Router();

router.use(authenticate);

// Baca: semua role (kasir perlu lihat pesanan untuk membayar).
router.get('/', handleList);
// REV 2.4: route by-table sebelum /:id biar tidak ditangkap sebagai param.
router.get('/table/:tableNumber', handleListByTable);
router.get('/:id', handleDetail);

// Mencatat & mengubah pesanan: semua role (waiter + kasir + owner).
router.post('/', handleCreate);
router.post('/:id/items', handleAddItems);
// REV 2.4: update item per-row - qty + notes (stock adjust via delta + audit log)
router.patch('/:id/items/:itemId', handleUpdateItem);
// REV 2.14: ubah varian/paket item terbuka in-place (reverse stok lama → apply stok baru)
router.patch('/:id/items/:itemId/variant', handleChangeItemVariant);

// Hapus item: hanya waiter + owner (kasir tidak boleh menghapus/membatalkan pesanan).
const waiterOrOwner = requireRole(UserRole.waiter, UserRole.owner);
router.delete('/:id/items/:itemId', waiterOrOwner, handleDeleteItem);

// Owner + cashier saja (REV 2.5: payment slice + combine)
const ownerOrCashier = requireRole(UserRole.owner, UserRole.cashier);
router.post('/:id/payments', ownerOrCashier, handleAddPayment);
router.delete('/:id/payments/:paymentId', ownerOrCashier, handleRemovePayment);
// Void: izin tergantung status order (dicek di service voidTransaction).
//   - order belum dibayar (open) -> waiter atau owner
//   - order sudah dibayar (paid) -> owner saja
router.post('/:id/void', handleVoid);
router.post('/merge', ownerOrCashier, handleMerge);
router.post('/:id/unmerge', ownerOrCashier, handleUnmerge);

export default router;
