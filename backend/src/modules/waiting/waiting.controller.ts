// Controller modul waiting. Tipis — delegate ke service.
// Semua endpoint authenticated; semua role boleh (gate di routes).

import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { sendSuccess } from '../../utils/response';
import { unauthorized } from '../../utils/errors';
import { createWaitingSchema, seatWaitingSchema } from './waiting.schema';
import * as waitingService from './waiting.service';

export const handleList = asyncHandler(async (_req: Request, res: Response) => {
  const entries = await waitingService.listWaiting();
  sendSuccess(res, { entries }, 'Daftar tunggu');
});

export const handleCreate = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const input = createWaitingSchema.parse(req.body);
  const entry = await waitingService.createWaiting(req.user.id, input);
  sendSuccess(res, { entry }, 'Antrian ditambahkan', 201);
});

export const handleSeat = asyncHandler(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { tableNumber } = seatWaitingSchema.parse(req.body);
  const entry = await waitingService.seatWaiting(id, tableNumber);
  sendSuccess(res, { entry }, 'Antrian didudukkan');
});

export const handleCancel = asyncHandler(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const entry = await waitingService.cancelWaiting(id);
  sendSuccess(res, { entry }, 'Antrian dibatalkan');
});
