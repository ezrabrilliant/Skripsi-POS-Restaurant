// Service modul waiting (daftar tunggu meja).
// Logika: tambah antrian, lihat antrian aktif (FIFO), tandai dipanggil/duduk, batalkan.
// Status mengikuti enum WaitingStatus: waiting -> seated / cancelled.
// Yang tampil di layar hanya `waiting`; `seated`/`cancelled` disimpan untuk riwayat.

import { prisma } from '../../config/prisma';
import { AppError, notFound } from '../../utils/errors';
import type { CreateWaitingInput } from './waiting.schema';

export interface WaitingEntryView {
  id: number;
  name: string;
  partySize: number;
  note: string | null;
  status: 'waiting' | 'seated' | 'cancelled';
  createdAt: string;
  seatedAt: string | null;
  seatedTableNumber: number | null;
  createdById: number;
  createdByName: string | null;
}

type WaitingRow = {
  id: number;
  name: string;
  partySize: number;
  note: string | null;
  status: 'waiting' | 'seated' | 'cancelled';
  createdAt: Date;
  seatedAt: Date | null;
  seatedTableNumber: number | null;
  createdById: number;
  createdBy?: { name: string } | null;
};

function toView(row: WaitingRow): WaitingEntryView {
  return {
    id: row.id,
    name: row.name,
    partySize: row.partySize,
    note: row.note,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    seatedAt: row.seatedAt ? row.seatedAt.toISOString() : null,
    seatedTableNumber: row.seatedTableNumber,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
  };
}

const includeCreator = { createdBy: { select: { name: true } } } as const;

/** Daftar antrian yang masih MENUNGGU, urut paling lama dulu (FIFO). */
export async function listWaiting(): Promise<WaitingEntryView[]> {
  const rows = await prisma.waitingEntry.findMany({
    where: { status: 'waiting' },
    orderBy: { createdAt: 'asc' },
    include: includeCreator,
  });
  return rows.map(toView);
}

/** Tambah satu pelanggan ke daftar tunggu. */
export async function createWaiting(
  userId: number,
  input: CreateWaitingInput,
): Promise<WaitingEntryView> {
  const row = await prisma.waitingEntry.create({
    data: {
      name: input.name,
      partySize: input.partySize,
      note: input.note,
      createdById: userId,
    },
    include: includeCreator,
  });
  return toView(row);
}

/** Ambil entri yang MASIH menunggu, atau lempar error. Mencegah satu antrian
 *  dipanggil/dibatalkan dua kali (mis. dua perangkat menekan bersamaan). */
async function getStillWaitingOrThrow(id: number) {
  const row = await prisma.waitingEntry.findUnique({ where: { id } });
  if (!row) throw notFound('Antrian');
  if (row.status !== 'waiting') {
    throw new AppError('Antrian ini sudah diproses (dipanggil atau dibatalkan)', 409);
  }
  return row;
}

/** Tandai antrian sudah dipanggil & didudukkan di sebuah meja. */
export async function seatWaiting(id: number, tableNumber: number): Promise<WaitingEntryView> {
  await getStillWaitingOrThrow(id);
  const row = await prisma.waitingEntry.update({
    where: { id },
    data: {
      status: 'seated',
      seatedAt: new Date(),
      seatedTableNumber: tableNumber,
    },
    include: includeCreator,
  });
  return toView(row);
}

/** Tandai antrian batal (pelanggan pergi sebelum dapat meja). */
export async function cancelWaiting(id: number): Promise<WaitingEntryView> {
  await getStillWaitingOrThrow(id);
  const row = await prisma.waitingEntry.update({
    where: { id },
    data: { status: 'cancelled' },
    include: includeCreator,
  });
  return toView(row);
}
