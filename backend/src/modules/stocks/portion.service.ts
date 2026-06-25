// Service modul stocks/portion. REV 2.2/2.3 - operasional stok porsi siap jual.
//
// Konsep utama:
//   - Auto-snapshot opening_qty_today: dipicu lazy saat list/detail dipanggil di
//     hari baru (open_qty_date < today). Single bulk UPDATE menyalin current_qty
//     ke opening_qty_today untuk semua PortionStock yang belum di-snapshot.
//   - Restock pagi: qty bebas (kelipatan 5 cuma saran di pre-fill UI). Batch update + audit.
//   - Barang masuk (restock darurat tengah hari): qty bebas, satu item per call.
//   - Opname: bandingkan qtyFisik vs currentQty per item, hanya buat audit log
//     untuk item yang punya selisih (efisiensi).
//   - Mark habis: shortcut set currentQty=0, audit reason=manualAdjust.
//
// Permission per REV 2.3 matrix: view + opname pagi + mark habis + barang masuk +
// restock pagi semua TERBUKA untuk owner+kasir+waiter (gate hanya `authenticate`).

import { Prisma, PortionMovementReason, StockType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError, notFound } from '../../utils/errors';
import { restoNow } from '../shifts/shift-time';
import { getShiftWindow } from '../settings/settings.service';
import type {
  RestockMorningInput,
  EmergencyInInput,
  OpnameInput,
  MarkHabisInput,
  ListPortionQuery,
} from './portion.schema';

// ============================================================
// View shape
// ============================================================

export interface PortionStockView {
  menuId: number;
  menuName: string;
  category: string;
  // Foto menu untuk ditampilkan di daftar stok (sama seperti di halaman Menu). null = belum berfoto.
  imageUrl: string | null;
  // REV 2.8.1: daftar kini menampilkan SEMUA menu, jadi tipe-nya disertakan untuk
  // filter (portion = tracked stok porsi; linked = ikut stok menu lain; nonStock = tak di-track).
  stockType: StockType;
  // null untuk menu non-portion (linked/nonStock) yang tak punya baris PortionStock.
  currentQty: number | null;
  minStock: number | null;
  openingQtyToday: number | null;
  openingQtyDate: string | null; // YYYY-MM-DD
  suggestedRestockMorning: number; // 0 kalau >= min / non-portion
  isLow: boolean; // currentQty <= minStock (false untuk non-portion)
  updatedAt: string;
  // REV 2.8: timestamp aktivitas MANUAL terbaru (restock/opname/markHabis),
  // exclude order/refundVoid. null = belum pernah di-stok manual / non-portion.
  lastStockedAt: string | null;
}

export interface PortionMovementView {
  id: number;
  delta: number;
  reason: PortionMovementReason;
  qtyBefore: number | null;
  qtyAfter: number | null;
  note: string | null;
  userId: number;
  userName: string;
  // REV 2.8: tautan FK ke dokumen sumber (null untuk movement non-transaksi).
  transactionId: number | null;
  transactionItemId: number | null;
  createdAt: string;
}

type PortionStockWithMenu = Prisma.PortionStockGetPayload<{ include: { menu: true } }>;

function suggestedRestock(currentQty: number, minStock: number): number {
  if (currentQty >= minStock) return 0;
  return Math.ceil((minStock - currentQty) / 5) * 5;
}

// Mapper untuk write-op (selalu menu stockType=portion yang punya baris stok).
function toPortionStockView(
  stock: PortionStockWithMenu,
  lastStockedAt: Date | null = null,
): PortionStockView {
  return {
    menuId: stock.menuId,
    menuName: stock.menu.name,
    category: stock.menu.category,
    imageUrl: stock.menu.imageUrl,
    stockType: stock.menu.stockType,
    currentQty: stock.currentQty,
    minStock: stock.minStock,
    openingQtyToday: stock.openingQtyToday,
    openingQtyDate: stock.openingQtyDate.toISOString().substring(0, 10),
    suggestedRestockMorning: suggestedRestock(stock.currentQty, stock.minStock),
    isLow: stock.currentQty < stock.minStock,
    updatedAt: stock.updatedAt.toISOString(),
    lastStockedAt: lastStockedAt ? lastStockedAt.toISOString() : null,
  };
}

type MenuWithStock = Prisma.MenuGetPayload<{ include: { portionStock: true } }>;

// REV 2.8.1: mapper untuk LIST yang menampilkan SEMUA menu. Menu non-portion
// (linked/nonStock) tak punya PortionStock → field stok null.
function toMenuStockView(menu: MenuWithStock, lastStockedAt: Date | null): PortionStockView {
  // "Tracked" ditentukan stockType, BUKAN ada/tidaknya baris PortionStock. Baris stok
  // nyasar di menu non-portion (data lama) diabaikan supaya tampilan konsisten dgn tipe.
  const tracked = menu.stockType === StockType.portion;
  const portionStock = tracked ? menu.portionStock : null;
  return {
    menuId: menu.id,
    menuName: menu.name,
    category: menu.category,
    imageUrl: menu.imageUrl,
    stockType: menu.stockType,
    currentQty: portionStock ? portionStock.currentQty : null,
    minStock: portionStock ? portionStock.minStock : null,
    openingQtyToday: portionStock ? portionStock.openingQtyToday : null,
    openingQtyDate: portionStock ? portionStock.openingQtyDate.toISOString().substring(0, 10) : null,
    suggestedRestockMorning: portionStock ? suggestedRestock(portionStock.currentQty, portionStock.minStock) : 0,
    isLow: portionStock ? portionStock.currentQty < portionStock.minStock : false,
    updatedAt: (portionStock ? portionStock.updatedAt : menu.updatedAt).toISOString(),
    lastStockedAt: tracked && lastStockedAt ? lastStockedAt.toISOString() : null,
  };
}

// REV 2.8: reason yang dihitung sebagai "aktivitas stok manual" (exclude order/refundVoid).
const MANUAL_PORTION_REASONS = [
  PortionMovementReason.restockMorning,
  PortionMovementReason.restockEmergency,
  PortionMovementReason.manualAdjust,
];

// ============================================================
// Helpers
// ============================================================

function todayDateOnly(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/// Lazy trigger snapshot opening_qty_today di hari baru. Idempotent - hanya
/// menyentuh row yang opening_qty_date-nya masih kemarin (atau lebih lama).
/// Dipakai single bulk SQL karena Prisma updateMany tidak bisa copy nilai antar kolom.
async function ensureOpeningSnapshot(): Promise<void> {
  const today = todayDateOnly();
  await prisma.$executeRaw`
    UPDATE portion_stocks
    SET opening_qty_today = current_qty,
        opening_qty_date = ${today}
    WHERE opening_qty_date < ${today}
  `;
}

// ============================================================
// Read operations
// ============================================================

export async function listPortionStocks(query: ListPortionQuery): Promise<PortionStockView[]> {
  await ensureOpeningSnapshot();

  // REV 2.8.1: tampilkan SEMUA menu aktif (bukan cuma yang punya baris stok), supaya
  // frontend bisa filter per tipe (tracked/linked/non-stok). Menu non-portion → stok null.
  const menus = await prisma.menu.findMany({
    where: { isActive: true, category: query.category },
    include: { portionStock: true },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });

  // REV 2.8: satu groupBy untuk "terakhir di-stok" = movement manual terbaru per menu.
  const lastManual = await prisma.portionMovement.groupBy({
    by: ['menuId'],
    where: { reason: { in: MANUAL_PORTION_REASONS } },
    _max: { createdAt: true },
  });
  const lastMap = new Map<number, Date>();
  for (const g of lastManual) {
    if (g._max.createdAt) lastMap.set(g.menuId, g._max.createdAt);
  }

  let views = menus.map((m) => toMenuStockView(m, lastMap.get(m.id) ?? null));
  if (query.lowStock) {
    views = views.filter((v) => v.isLow);
  }
  return views;
}

export interface PortionStockDetail extends PortionStockView {
  recentMovements: PortionMovementView[];
}

export async function getPortionStockDetail(
  menuId: number,
  movementsLimit = 20,
): Promise<PortionStockDetail> {
  await ensureOpeningSnapshot();

  const stock = await prisma.portionStock.findUnique({
    where: { menuId },
    include: { menu: true },
  });
  if (!stock) throw notFound('PortionStock');

  const movements = await prisma.portionMovement.findMany({
    where: { menuId },
    orderBy: { createdAt: 'desc' },
    take: movementsLimit,
    include: { user: { select: { name: true } } },
  });

  // REV 2.8: lastStockedAt eksak dari aggregate (independen dari window movementsLimit).
  const agg = await prisma.portionMovement.aggregate({
    where: { menuId, reason: { in: MANUAL_PORTION_REASONS } },
    _max: { createdAt: true },
  });

  return {
    ...toPortionStockView(stock, agg._max.createdAt ?? null),
    recentMovements: movements.map((m) => ({
      id: m.id,
      delta: m.delta,
      reason: m.reason,
      qtyBefore: m.qtyBefore,
      qtyAfter: m.qtyAfter,
      note: m.note,
      userId: m.userId,
      userName: m.user.name,
      transactionId: m.transactionId,
      transactionItemId: m.transactionItemId,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

// ============================================================
// Write operations
// ============================================================

/// Restock pagi batch. Qty bebas (kelipatan 5 hanya saran di pre-fill UI). Semua dalam
/// satu transaction supaya kalau ada menuId tidak valid, semua di-rollback.
export async function restockMorning(
  userId: number,
  input: RestockMorningInput,
): Promise<PortionStockView[]> {
  return prisma.$transaction(async (tx) => {
    const results: PortionStockView[] = [];
    for (const item of input.items) {
      const stock = await tx.portionStock.findUnique({
        where: { menuId: item.menuId },
        include: { menu: true },
      });
      if (!stock) {
        throw new AppError(`PortionStock untuk menuId=${item.menuId} tidak ditemukan`, 400);
      }
      const updated = await tx.portionStock.update({
        where: { menuId: item.menuId },
        data: { currentQty: { increment: item.qty } },
        include: { menu: true },
      });
      await tx.portionMovement.create({
        data: {
          menuId: item.menuId,
          delta: item.qty,
          reason: PortionMovementReason.restockMorning,
          qtyBefore: updated.currentQty - item.qty,
          qtyAfter: updated.currentQty,
          note: `Restock pagi: +${item.qty} (${stock.menu.name})`,
          userId,
        },
      });
      results.push(toPortionStockView(updated));
    }
    return results;
  });
}

/// Barang masuk (restock darurat tengah hari). Satu item per call karena spec
/// menyebut "fitur Barang Masuk" untuk update reaktif saat barang sampai.
export async function emergencyIn(
  userId: number,
  input: EmergencyInInput,
): Promise<PortionStockView> {
  return prisma.$transaction(async (tx) => {
    const stock = await tx.portionStock.findUnique({
      where: { menuId: input.menuId },
      include: { menu: true },
    });
    if (!stock) {
      throw new AppError(`PortionStock untuk menuId=${input.menuId} tidak ditemukan`, 400);
    }
    const updated = await tx.portionStock.update({
      where: { menuId: input.menuId },
      data: { currentQty: { increment: input.qty } },
      include: { menu: true },
    });
    await tx.portionMovement.create({
      data: {
        menuId: input.menuId,
        delta: input.qty,
        reason: PortionMovementReason.restockEmergency,
        qtyBefore: updated.currentQty - input.qty,
        qtyAfter: updated.currentQty,
        note: input.note ?? `Barang masuk darurat: +${input.qty} (${stock.menu.name})`,
        userId,
      },
    });
    return toPortionStockView(updated);
  });
}

/// Opname: hanya buat audit log untuk item yang punya selisih (qtyFisik !== currentQty).
/// Item dengan selisih 0 tetap dianggap sukses ter-opname tapi tidak mencatat movement.
export async function opname(
  userId: number,
  input: OpnameInput,
): Promise<PortionStockView[]> {
  return prisma.$transaction(async (tx) => {
    const results: PortionStockView[] = [];
    for (const item of input.items) {
      const stock = await tx.portionStock.findUnique({
        where: { menuId: item.menuId },
        include: { menu: true },
      });
      if (!stock) {
        throw new AppError(`PortionStock untuk menuId=${item.menuId} tidak ditemukan`, 400);
      }
      const selisih = item.qtyFisik - stock.currentQty;
      if (selisih !== 0) {
        await tx.portionStock.update({
          where: { menuId: item.menuId },
          data: { currentQty: item.qtyFisik },
        });
        const sign = selisih > 0 ? '+' : '';
        const prefix = input.note ?? 'Opname';
        await tx.portionMovement.create({
          data: {
            menuId: item.menuId,
            delta: selisih,
            reason: PortionMovementReason.manualAdjust,
            qtyBefore: stock.currentQty,
            qtyAfter: item.qtyFisik,
            note: `${prefix}: selisih ${sign}${selisih} (sistem ${stock.currentQty} → fisik ${item.qtyFisik})`,
            userId,
          },
        });
      }
      const updated = await tx.portionStock.findUniqueOrThrow({
        where: { menuId: item.menuId },
        include: { menu: true },
      });
      results.push(toPortionStockView(updated));
    }
    return results;
  });
}

/// Mark habis: shortcut set currentQty=0 dengan audit log manualAdjust.
/// Idempotent - kalau sudah 0, tidak buat audit baru.
export async function markHabis(
  menuId: number,
  userId: number,
  input: MarkHabisInput,
): Promise<PortionStockView> {
  const stock = await prisma.portionStock.findUnique({
    where: { menuId },
    include: { menu: true },
  });
  if (!stock) throw notFound('PortionStock');

  if (stock.currentQty === 0) {
    // Sudah habis, no-op
    return toPortionStockView(stock);
  }

  const delta = -stock.currentQty;
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.portionStock.update({
      where: { menuId },
      data: { currentQty: 0 },
      include: { menu: true },
    });
    await tx.portionMovement.create({
      data: {
        menuId,
        delta,
        reason: PortionMovementReason.manualAdjust,
        qtyBefore: stock.currentQty,
        qtyAfter: 0,
        note:
          input.note ??
          `Mark habis: dari ${stock.currentQty} ke 0 (${stock.menu.name})`,
        userId,
      },
    });
    return u;
  });
  return toPortionStockView(updated);
}

// ============================================================
// Status opname harian (untuk reminder kasir/waiter)
// ============================================================

export interface OpnameStatus {
  /// true kalau sudah ada opname yang tercatat pada tanggal kalender resto-local hari ini.
  doneToday: boolean;
  /// ISO timestamp opname terakhir (kapanpun), null kalau belum pernah opname.
  lastOpnameAt: string | null;
}

/// Status "stok opname hari ini sudah dilakukan?". Opname tercatat sebagai movement
/// reason=manualAdjust dengan note prefix "Opname" (frontend selalu kirim note:'Opname';
/// markHabis pakai note "Mark habis:" → tidak ikut). Tanggal dibandingkan di timezone
/// resto (restoNow) supaya batas hari benar.
/// Catatan keterbatasan: opname yang SEMUA item-nya cocok (selisih 0) tidak menulis
/// movement apapun, jadi tidak terdeteksi (reminder bisa tetap muncul) - dianggap
/// dapat diterima untuk sekadar nudge.
export async function getOpnameStatus(): Promise<OpnameStatus> {
  const { timezone } = await getShiftWindow();
  const last = await prisma.portionMovement.findFirst({
    where: {
      reason: PortionMovementReason.manualAdjust,
      note: { startsWith: 'Opname' },
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (!last) return { doneToday: false, lastOpnameAt: null };
  const todayKey = restoNow(timezone).dateOnly.getTime();
  const lastKey = restoNow(timezone, last.createdAt).dateOnly.getTime();
  return { doneToday: lastKey === todayKey, lastOpnameAt: last.createdAt.toISOString() };
}
