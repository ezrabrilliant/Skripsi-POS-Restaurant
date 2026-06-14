// Smoke: guard "stok TIDAK boleh minus" (assertStockNotNegative di transactions.service).
// Skenario: over-order ditolak / exact-order habis / sold-out ditolak / 2-paralel tepat 1 lolos.
// Jalankan: cd backend && npx tsx --env-file=.env scripts/smoke-stock-guard.ts
//
// Catatan: dipakai langsung di DEV DB. Script ini HANYA membuat + menghapus data
// miliknya sendiri (1 menu SMOKE + stoknya + transaksi yang ia buat). TIDAK
// menyentuh shift/menu/transaksi pre-existing. Memakai shift kasir yang SUDAH
// aktif (createTransaction auto-resolve single active shift) - tidak membuat/menutup
// shift apa pun, supaya tidak mengganggu operasi nyata.
import { StockType } from '@prisma/client';
import { prisma } from '../src/config/prisma';
import { createTransaction } from '../src/modules/transactions/transactions.service';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, extra = ''): void {
  if (ok) {
    pass++;
    console.log(`  PASS ${name}`);
  } else {
    fail++;
    console.error(`  FAIL ${name} ${extra}`);
  }
}

async function main(): Promise<void> {
  // Butuh shift kasir aktif (createTransaction.resolveActiveShift). JANGAN buka/tutup
  // shift di sini - pakai yang sudah ada supaya aman di DEV. (@@unique([activeMarker])
  // menjamin maksimal 1 shift aktif, jadi findFirst cukup.)
  const open = await prisma.shift.findFirst({ where: { activeMarker: 1 } });
  if (!open) {
    throw new Error('Tidak ada shift kasir aktif - buka shift dulu sebelum smoke.');
  }
  const cashierId = open.cashierId;

  const menu = await prisma.menu.create({
    data: {
      name: `SMOKE Stok ${Date.now()}`,
      category: 'Smoke',
      price: 1000,
      stockType: StockType.portion,
      kind: 'simple',
      // posVisible default true; menu ini dihapus di finally jadi tak tampil lama di POS.
    },
  });
  await prisma.portionStock.create({ data: { menuId: menu.id, currentQty: 3, minStock: 0 } });

  const createdTxIds: number[] = [];
  const order = (qty: number) =>
    createTransaction(cashierId, { orderType: 'takeaway', items: [{ menuId: menu.id, qty }] });

  try {
    // 1. over-order (4 dari stok 3) harus ditolak, stok tak berubah.
    try {
      await order(4);
      check('over-order ditolak', false, '(harusnya throw)');
    } catch (e: any) {
      check('over-order ditolak', /tidak cukup/i.test(e.message), e.message);
    }

    // 2. exact-order (3 dari 3) lolos, stok jadi 0.
    const tx = await order(3);
    createdTxIds.push(tx.id);
    const s1 = await prisma.portionStock.findUnique({ where: { menuId: menu.id } });
    check('exact-order ok, stok 0', s1?.currentQty === 0, `currentQty=${s1?.currentQty}`);

    // 3. sold-out (1 dari 0) ditolak.
    try {
      await order(1);
      check('sold-out ditolak', false, '(harusnya throw)');
    } catch (e: any) {
      check('sold-out ditolak', /tidak cukup/i.test(e.message), e.message);
    }

    // 4. race 2-paralel pada stok 3, masing-masing minta 2: tepat 1 lolos, 1 ditolak.
    await prisma.portionStock.update({ where: { menuId: menu.id }, data: { currentQty: 3 } });
    const results = await Promise.allSettled([order(2), order(2)]);
    const okResults = results.filter((r) => r.status === 'fulfilled');
    const rejResults = results.filter((r) => r.status === 'rejected');
    okResults.forEach((r: any) => createdTxIds.push(r.value.id));
    check(
      '2-paralel: tepat 1 lolos',
      okResults.length === 1 && rejResults.length === 1,
      `ok=${okResults.length} rej=${rejResults.length}`,
    );
    const s2 = await prisma.portionStock.findUnique({ where: { menuId: menu.id } });
    check('2-paralel: stok tidak minus', (s2?.currentQty ?? -1) >= 0, `currentQty=${s2?.currentQty}`);
  } finally {
    // Cleanup HANYA data milik smoke ini.
    for (const id of createdTxIds) {
      await prisma.transactionItem.deleteMany({ where: { transactionId: id } });
      await prisma.portionMovement.deleteMany({ where: { transactionId: id } });
      await prisma.transaction.delete({ where: { id } }).catch(() => {});
    }
    await prisma.portionMovement.deleteMany({ where: { menuId: menu.id } });
    await prisma.portionStock.deleteMany({ where: { menuId: menu.id } });
    await prisma.transactionItem.deleteMany({ where: { menuId: menu.id } });
    await prisma.menu.delete({ where: { id: menu.id } }).catch(() => {});
  }

  console.log(`\n  ${pass} passed, ${fail} failed`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
