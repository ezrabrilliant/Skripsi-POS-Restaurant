// Routes modul waiting (daftar tunggu meja).
// Semua role authenticated boleh (waiter/kasir/owner) — sama seperti hak input pesanan,
// jadi cukup `authenticate` tanpa requireRole.

import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { handleList, handleCreate, handleSeat, handleCancel } from './waiting.controller';

const router = Router();
router.use(authenticate);

router.get('/', handleList);
router.post('/', handleCreate);
router.post('/:id/seat', handleSeat);
router.post('/:id/cancel', handleCancel);

export default router;
