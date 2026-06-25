// ============================================================
// menus.service — "DAPUR" data menu
// ============================================================
//
// File ini yang benar-benar mengambil & menyimpan data menu ke database.
// Penghubung (menus.controller) cuma menerima permintaan dari layar, lalu
// menyuruh file ini bekerja dan mengembalikan hasilnya.
//
// Isi file dibagi jadi beberapa bagian (cari tulisan "BAGIAN ..."):
//   BAGIAN 1 — Bentuk data menu yang dikirim ke layar (perapian/mapper)
//   BAGIAN 2 — Ambil daftar menu & satu menu
//   BAGIAN 3 — Ambil rincian lengkap (varian, paket, pilihan)
//   BAGIAN 4 — Riwayat perubahan harga modal
//   BAGIAN 5 — Simpan menu lengkap (buat / ubah) beserta varian & paketnya
//   BAGIAN 6 — Cara lama menyimpan menu sederhana (saat ini tidak dipakai)
//   BAGIAN 7 — Nonaktifkan & aktifkan kembali menu
//
// Beberapa istilah yang sering muncul:
//   - "stok porsi" (portion)  = menu yang stoknya dihitung butir per butir.
//   - "stok ikut" (linked)    = menu yang stoknya menumpang ke menu lain.
//   - "tanpa stok" (nonStock) = menu yang tidak dihitung stoknya.
//   - "varian" = pilihan dari satu menu (mis. Ayam: Dada / Paha).
//   - "paket"  = satu menu berisi beberapa item tetap + slot pilihan.
//   - "modal" (cost) = harga pokok (COGS), hanya boleh dilihat pemilik (owner).
//
// Catatan stok porsi: saat menu porsi dibuat, "kartu stok" (PortionStock)
// otomatis dibuatkan dengan isi 0. Kalau nanti menu berubah dari porsi jadi
// bukan-porsi, kartu stoknya TIDAK dihapus supaya riwayatnya tetap utuh.

import { Prisma, StockType, MenuKind } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError, notFound } from '../../utils/errors';
import type {
  CreateMenuInput,
  UpdateMenuInput,
  ListMenuQuery,
  MenuUpsertInput,
} from './menus.schema';

// ============================================================
// BAGIAN 1 — Bentuk data menu untuk layar (perapian/mapper)
// Data dari database masih "mentah" (mis. harga berbentuk Decimal, tanggal
// berbentuk objek). Bagian ini merapikannya jadi bentuk sederhana yang
// gampang dipakai layar (harga jadi angka biasa, tanggal jadi teks).
// ============================================================

interface MenuPortionStockView {
  currentQty: number;
  minStock: number;
  openingQtyToday: number;
  openingQtyDate: string; // YYYY-MM-DD
  updatedAt: string;
}

export interface MenuView {
  id: number;
  name: string;
  category: string;
  price: number; // harga jual, sudah jadi angka biasa (bukan format database)
  stockType: StockType;
  kind: MenuKind; // jenis menu: biasa / varian / paket
  posVisible: boolean; // tampil di layar kasir? (SKU stok tersembunyi = false)
  minStock: number | null;
  imageUrl: string | null;
  subOptions: Prisma.JsonValue;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  portionStock: MenuPortionStockView | null;
  // Hanya terisi kalau daftar diminta sekalian dengan angka penjualan. Isinya
  // total berapa porsi menu ini pernah terjual (dihitung dari pesanan yang
  // sudah dibayar). Dipakai untuk mengurutkan menu terlaris di layar kasir.
  salesCount?: number;
}

type MenuWithStock = Prisma.MenuGetPayload<{ include: { portionStock: true } }>;

// Merapikan satu menu mentah dari database jadi bentuk siap-pakai untuk layar.
function toMenuView(menu: MenuWithStock): MenuView {
  // Mengembalikan: satu menu rapi (harga jadi angka biasa, tanggal jadi teks,
  // kartu stok ikut disertakan kalau menu ini memang dihitung stoknya).
  return {
    id: menu.id,
    name: menu.name,
    category: menu.category,
    price: menu.price.toNumber(),
    stockType: menu.stockType,
    kind: menu.kind,
    posVisible: menu.posVisible,
    minStock: menu.minStock,
    imageUrl: menu.imageUrl,
    subOptions: menu.subOptions,
    isActive: menu.isActive,
    createdAt: menu.createdAt.toISOString(),
    updatedAt: menu.updatedAt.toISOString(),
    portionStock: menu.portionStock
      ? {
          currentQty: menu.portionStock.currentQty,
          minStock: menu.portionStock.minStock,
          openingQtyToday: menu.portionStock.openingQtyToday,
          openingQtyDate: menu.portionStock.openingQtyDate.toISOString().substring(0, 10),
          updatedAt: menu.portionStock.updatedAt.toISOString(),
        }
      : null,
  };
}

// ============================================================
// BAGIAN 2 — Ambil daftar menu & satu menu
// ============================================================

// Mengambil daftar menu sesuai permintaan layar.
export async function listMenus(query: ListMenuQuery, includeCost = false): Promise<MenuDetail[]> {
  // Untuk layar kasir (includeHidden=false): tampilkan hanya menu yang memang
  // muncul di kasir. Untuk pemilik (includeHidden=true): tampilkan SEMUA menu,
  // termasuk SKU stok yang biasanya disembunyikan. Saringan "hanya yang aktif"
  // tetap berlaku terpisah (defaultnya menyala).
  const menus = await prisma.menu.findMany({
    where: {
      isActive: query.activeOnly ? true : undefined,
      posVisible: query.includeHidden ? undefined : true,
      category: query.category,
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
    include: menuDetailInclude,
  });

  // Kalau layar minta angka penjualan: hitung total porsi terjual per menu, hanya
  // dari pesanan yang sudah dibayar. Pesanan yang sudah digabung ke meja lain tidak
  // ikut dihitung supaya tidak terhitung dua kali. Layar kasir pakai angka ini
  // untuk mengurutkan menu terlaris.
  let salesMap: Map<number, number> | null = null;
  if (query.includePopularity) {
    const grouped = await prisma.transactionItem.groupBy({
      by: ['menuId'],
      where: {
        transaction: {
          status: 'paid',
          mergedIntoId: null,
        },
      },
      _sum: { qty: true },
    });
    salesMap = new Map(grouped.map((g) => [g.menuId, g._sum.qty ?? 0]));
  }

  // Mengembalikan: daftar menu yang sudah rapi. Kalau tadi diminta, tiap menu
  // juga membawa angka penjualannya (menu yang belum pernah terjual = 0).
  return menus.map((m) => {
    const detail = toMenuDetail(m, includeCost);
    if (salesMap) detail.salesCount = salesMap.get(m.id) ?? 0;
    return detail;
  });
}

// Mengambil satu menu berdasarkan nomornya (bentuk ringkas, tanpa varian/paket).
export async function getMenuById(id: number, includeCost = false): Promise<MenuView> {
  const menu = await prisma.menu.findUnique({
    where: { id },
    include: { portionStock: true },
  });
  // Tidak ketemu -> hentikan dengan pesan "Menu tidak ditemukan".
  if (!menu) throw notFound('Menu');
  // Bentuk ringkas ini memang tidak memuat modal; penanda includeCost sengaja
  // diabaikan di sini supaya bentuk pemanggilannya seragam dengan fungsi lain.
  void includeCost;
  // Mengembalikan: satu menu yang sudah rapi.
  return toMenuView(menu);
}

// ============================================================
// BAGIAN 3 — Ambil rincian lengkap (varian, paket, pilihan)
// Ini versi "lengkap" dari sebuah menu: ikut membawa kelompok pilihan,
// daftar varian, dan komponen paket. Dipakai saat layar perlu menampilkan
// atau menyunting menu varian/paket secara utuh.
// ============================================================

export interface MenuOptionDetail {
  id: number;
  label: string;
  displayOrder: number;
}
export interface MenuOptionGroupDetail {
  id: number;
  name: string;
  affectsVariant: boolean;
  displayOrder: number;
  options: MenuOptionDetail[];
}
export interface MenuVariantDetail {
  id: number;
  label: string;
  price: number;
  stockTargetMenuId: number | null;
  costSourceMenuId: number | null;
  isActive: boolean;
  displayOrder: number;
  // Daftar pilihan yang menyusun varian ini (mis. "Dada" + "Bakar").
  optionIds: number[];
}
export interface PaketChoiceOptionDetail {
  id: number;
  label: string;
  targetMenuId: number | null;
  targetVariantId: number | null;
  upcharge: number;
}
export interface PaketComponentDetail {
  id: number;
  kind: 'fixed' | 'choice';
  label: string;
  qty: number;
  displayOrder: number;
  targetMenuId: number | null;
  targetVariantId: number | null;
  choiceOptions: PaketChoiceOptionDetail[];
}

export interface MenuDetail extends MenuView {
  // Harga modal (harga pokok) menu ini. Hanya ikut dikirim untuk pemilik (owner);
  // untuk yang lain isinya kosong (null).
  cost: number | null;
  optionGroups: MenuOptionGroupDetail[];
  variants: MenuVariantDetail[];
  paketComponents: PaketComponentDetail[];
}

// Daftar "bawaan" yang ikut diambil saat mengambil rincian menu: kartu stok,
// kelompok pilihan + pilihannya, varian, dan komponen paket — semuanya sudah
// diurutkan sesuai urutan tampil.
const menuDetailInclude = {
  portionStock: true,
  optionGroups: {
    orderBy: { displayOrder: 'asc' },
    include: { options: { orderBy: { displayOrder: 'asc' } } },
  },
  variants: {
    orderBy: { displayOrder: 'asc' },
    include: { options: true },
  },
  paketComponents: {
    orderBy: { displayOrder: 'asc' },
    include: { choiceOptions: true },
  },
} satisfies Prisma.MenuInclude;

type MenuWithDetail = Prisma.MenuGetPayload<{ include: typeof menuDetailInclude }>;

// Merapikan satu menu lengkap (beserta varian, paket, dan pilihannya) jadi
// bentuk siap-pakai untuk layar.
function toMenuDetail(menu: MenuWithDetail, includeCost = false): MenuDetail {
  // Mengembalikan: menu rapi + modal (hanya kalau diminta owner) + daftar
  // kelompok pilihan, varian, dan komponen paket yang sudah dirapikan.
  return {
    ...toMenuView(menu),
    cost: includeCost && menu.cost ? menu.cost.toNumber() : null,
    optionGroups: menu.optionGroups.map((g) => ({
      id: g.id,
      name: g.name,
      affectsVariant: g.affectsVariant,
      displayOrder: g.displayOrder,
      options: g.options.map((o) => ({
        id: o.id,
        label: o.label,
        displayOrder: o.displayOrder,
      })),
    })),
    variants: menu.variants.map((v) => ({
      id: v.id,
      label: v.label,
      price: v.price.toNumber(),
      stockTargetMenuId: v.stockTargetMenuId,
      costSourceMenuId: v.costSourceMenuId,
      isActive: v.isActive,
      displayOrder: v.displayOrder,
      optionIds: v.options.map((vo) => vo.optionId),
    })),
    paketComponents: menu.paketComponents.map((c) => ({
      id: c.id,
      kind: c.kind,
      label: c.label,
      qty: c.qty,
      displayOrder: c.displayOrder,
      targetMenuId: c.targetMenuId,
      targetVariantId: c.targetVariantId,
      choiceOptions: c.choiceOptions.map((co) => ({
        id: co.id,
        label: co.label,
        targetMenuId: co.targetMenuId,
        targetVariantId: co.targetVariantId,
        upcharge: co.upcharge.toNumber(),
      })),
    })),
  };
}

// Mengambil rincian lengkap satu menu (varian, paket, pilihan, kartu stok).
export async function getMenuDetail(id: number, includeCost = false): Promise<MenuDetail> {
  const menu = await prisma.menu.findUnique({
    where: { id },
    include: menuDetailInclude,
  });
  // Tidak ketemu -> hentikan dengan pesan "Menu tidak ditemukan".
  if (!menu) throw new AppError('Menu tidak ditemukan', 404);
  // Mengembalikan: satu menu lengkap yang sudah rapi.
  return toMenuDetail(menu, includeCost);
}

// ============================================================
// BAGIAN 4 — Riwayat perubahan harga modal
// Tiap kali pemilik mengubah harga modal sebuah menu, perubahannya dicatat.
// Bagian ini mengambil catatan itu untuk ditampilkan sebagai riwayat.
// ============================================================

export interface MenuCostMovementView {
  id: number;
  costBefore: number | null;
  costAfter: number | null;
  reason: 'initialSet' | 'manualEdit';
  note: string | null;
  userId: number;
  userName: string;
  createdAt: string;
}

// Mengambil riwayat perubahan harga modal sebuah menu, terbaru di atas.
export async function getCostHistory(menuId: number): Promise<MenuCostMovementView[]> {
  const rows = await prisma.menuCostMovement.findMany({
    where: { menuId },
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { name: true } } },
  });
  // Mengembalikan: daftar catatan perubahan modal (modal lama, modal baru,
  // alasannya, dan siapa yang mengubah), sudah dirapikan untuk layar.
  return rows.map((m) => ({
    id: m.id,
    costBefore: m.costBefore ? m.costBefore.toNumber() : null,
    costAfter: m.costAfter ? m.costAfter.toNumber() : null,
    reason: m.reason,
    note: m.note,
    userId: m.userId,
    userName: m.user.name,
    createdAt: m.createdAt.toISOString(),
  }));
}

// ============================================================
// BAGIAN 5 — Simpan menu lengkap (buat / ubah) + varian + paket
// Ini bagian terbesar. Satu pintu untuk membuat menu baru maupun mengubah
// menu yang sudah ada, sekaligus mengurus varian, paket, dan pilihannya.
// Semua dikerjakan dalam satu transaksi: kalau ada satu langkah gagal,
// SEMUA dibatalkan supaya data tidak setengah jadi.
// ============================================================

// Penerjemah pilihan jenis stok dari teks (yang dikirim layar) ke kode database.
const STOCK_TYPE_MAP: Record<MenuUpsertInput['stockType'], StockType> = {
  portion: StockType.portion,
  linked: StockType.linked,
  nonStock: StockType.nonStock,
};
// Penerjemah jenis menu dari teks (yang dikirim layar) ke kode database.
const MENU_KIND_MAP: Record<MenuUpsertInput['kind'], MenuKind> = {
  simple: MenuKind.simple,
  variant: MenuKind.variant,
  paket: MenuKind.paket,
};

/**
 * Menyimpan satu menu lengkap. Kalau id kosong (null) berarti membuat menu baru;
 * kalau id ada berarti mengubah menu yang sudah ada.
 *
 * Cara mengubah: untuk kelompok pilihan dan paket, yang lama dihapus dulu lalu
 * dibuat ulang dari isian baru (cara paling sederhana yang tetap benar). Varian
 * diperlakukan khusus — lihat penjelasannya di langkah 4 di bawah.
 */
export async function upsertMenu(
  id: number | null,
  input: MenuUpsertInput,
  userId: number,
): Promise<MenuDetail> {
  const stockType = STOCK_TYPE_MAP[input.stockType];
  const kind = MENU_KIND_MAP[input.kind];

  const menuId = await prisma.$transaction(async (tx) => {
    // Pastikan dulu semua menu/varian yang ditunjuk (target stok & isi paket) memang
    // ada. Pengecekan ditaruh di dalam transaksi supaya kalau ada yang salah, semua
    // langkah dibatalkan bersama dan tidak ada perubahan setengah jadi.
    await validateMenuReferences(tx, input);

    // 1. Menu utamanya dulu (buat baru atau ubah yang lama).
    let baseId: number;
    // Catatan varian lama (dipakai saat MENGUBAH, untuk mencocokkan varian lama
    // dengan varian baru). Saat MEMBUAT menu baru daftar ini kosong, jadi semua
    // varian dianggap baru.
    let existingVariants: { id: number; key: string }[] = [];
    if (id === null) {
      const created = await tx.menu.create({
        data: {
          name: input.name,
          category: input.category,
          price: new Prisma.Decimal(input.price),
          stockType,
          kind,
          posVisible: input.posVisible,
          minStock: input.minStock ?? null,
          imageUrl: input.imageUrl ?? null,
          cost: input.cost == null ? null : new Prisma.Decimal(input.cost),
        },
      });
      baseId = created.id;
      // Kalau menu baru ini langsung diisi harga modal, catat sebagai modal awal.
      if (input.cost != null) {
        await tx.menuCostMovement.create({
          data: {
            menuId: baseId,
            costBefore: null,
            costAfter: new Prisma.Decimal(input.cost),
            reason: 'initialSet',
            userId,
          },
        });
      }
    } else {
      const existing = await tx.menu.findUnique({ where: { id }, include: { portionStock: true } });
      // Menu yang mau diubah tidak ada -> hentikan dengan pesan jelas.
      if (!existing) throw new AppError('Menu tidak ditemukan', 404);
      await tx.menu.update({
        where: { id },
        data: {
          name: input.name,
          category: input.category,
          price: new Prisma.Decimal(input.price),
          stockType,
          kind,
          posVisible: input.posVisible,
          minStock: input.minStock ?? null,
          imageUrl: input.imageUrl ?? null,
          cost: input.cost == null ? null : new Prisma.Decimal(input.cost),
        },
      });
      baseId = id;
      // Catat kalau harga modal berubah. Kalau menu ini tadinya belum punya modal
      // lalu sekarang diisi, dicatat sebagai "modal awal" (umumnya: pemilik baru
      // pertama kali mengisi modal). Kalau modalnya sudah ada lalu diganti angkanya,
      // dicatat sebagai "ubah manual". Kalau tidak berubah, tidak dicatat apa-apa.
      const newCost = input.cost == null ? null : new Prisma.Decimal(input.cost);
      const changed =
        (existing.cost == null) !== (newCost == null) ||
        (existing.cost != null && newCost != null && !existing.cost.equals(newCost));
      if (changed) {
        await tx.menuCostMovement.create({
          data: {
            menuId: baseId,
            costBefore: existing.cost,
            costAfter: newCost,
            reason: existing.cost == null ? 'initialSet' : 'manualEdit',
            userId,
          },
        });
      }
      // Varian TIDAK dihapus-lalu-dibuat-ulang, melainkan dicocokkan satu per satu
      // supaya nomor (ID) tiap varian tetap. Alasannya: sebuah paket bisa menunjuk
      // ke varian tertentu; kalau varian dihapus, tautan paket itu ikut rusak. Maka
      // catat dulu varian-varian lama di sini SEBELUM kelompok pilihan dihapus.
      existingVariants = await captureExistingVariants(tx, baseId);
      // Kelompok pilihan dan komponen paket boleh dihapus-lalu-dibuat-ulang karena
      // tidak ditunjuk dari menu lain. Varian diurus tersendiri di langkah 4.
      await tx.menuOptionGroup.deleteMany({ where: { menuId: baseId } });
      await tx.paketComponent.deleteMany({ where: { paketMenuId: baseId } });
    }

    // 2. Siapkan "kartu stok" kalau menu ini pakai stok porsi. Kalau kartunya sudah
    //    ada, cukup perbarui batas stok minimumnya; kalau belum, buatkan kartu baru
    //    dengan isi 0.
    if (stockType === StockType.portion) {
      const ps = await tx.portionStock.findUnique({ where: { menuId: baseId } });
      const nextMin = input.minStock ?? 0;
      if (ps) {
        await tx.portionStock.update({ where: { menuId: baseId }, data: { minStock: nextMin } });
      } else {
        await tx.portionStock.create({ data: { menuId: baseId, currentQty: 0, minStock: nextMin } });
      }
    }

    // 3. Buat kelompok pilihan beserta pilihan-pilihannya. Sambil membuat, simpan
    //    catatan kecil untuk tiap kelompok yang ikut membentuk varian: dari nama
    //    pilihan -> nomor pilihannya. Catatan ini dipakai lagi di langkah 4 untuk
    //    menyambungkan varian ke pilihan yang benar.
    const variantGroupLookup = new Map<
      string,
      { groupOrder: number; labelToOptionId: Map<string, number> }
    >();
    for (const group of input.optionGroups) {
      const createdGroup = await tx.menuOptionGroup.create({
        data: {
          menuId: baseId,
          name: group.name,
          affectsVariant: group.affectsVariant,
          displayOrder: group.displayOrder,
        },
      });
      const labelToOptionId = new Map<string, number>();
      for (const opt of group.options) {
        const createdOpt = await tx.menuOption.create({
          data: {
            optionGroupId: createdGroup.id,
            label: opt.label,
            displayOrder: opt.displayOrder,
          },
        });
        labelToOptionId.set(opt.label, createdOpt.id);
      }
      // Hanya kelompok yang ikut membentuk varian yang dicatat di sini.
      // (Kelompok seperti "tingkat kepedasan" cuma jadi catatan, bukan varian.)
      if (group.affectsVariant) {
        variantGroupLookup.set(group.name, {
          groupOrder: group.displayOrder,
          labelToOptionId,
        });
      }
    }

    // 4. Cocokkan varian baru dengan varian lama berdasarkan kombinasi pilihannya
    //    (mis. "Dada + Bakar"). Yang cocok DIPERBARUI (nomornya tetap, jadi tautan
    //    paket aman); yang belum ada DIBUAT baru.
    const existingByKey = new Map(existingVariants.map((v) => [v.key, v.id]));
    const matchedExistingIds = new Set<number>();
    for (const variant of input.variants) {
      const data = {
        label: variant.label,
        price: new Prisma.Decimal(variant.price),
        stockTargetMenuId: variant.stockTargetMenuId,
        costSourceMenuId: variant.costSourceMenuId ?? null,
        isActive: variant.isActive,
        displayOrder: variant.displayOrder,
      };
      const key = canonicalVariantKey(variant.optionLabels, variant.label);
      const existingId = existingByKey.get(key);
      let variantId: number;
      if (existingId !== undefined && !matchedExistingIds.has(existingId)) {
        await tx.menuVariant.update({ where: { id: existingId }, data });
        matchedExistingIds.add(existingId);
        variantId = existingId;
      } else {
        const created = await tx.menuVariant.create({ data: { menuId: baseId, ...data } });
        variantId = created.id;
      }
      // Sambungkan varian ini ke pilihan-pilihan yang menyusunnya. Tautan lama
      // sudah ikut terhapus saat kelompok pilihan tadi dihapus, jadi di sini selalu
      // disambungkan ulang memakai nomor pilihan yang baru.
      for (const [groupName, optionLabel] of Object.entries(variant.optionLabels)) {
        const groupEntry = variantGroupLookup.get(groupName);
        // Kalau varian menunjuk ke pilihan yang tidak ada (atau ke kelompok yang
        // bukan pembentuk varian) -> tolak dengan pesan yang jelas.
        if (!groupEntry) {
          throw new AppError(
            `Varian "${variant.label}" mereferensikan opsi yang tidak ada`,
            400,
          );
        }
        const optionId = groupEntry.labelToOptionId.get(optionLabel);
        if (optionId === undefined) {
          throw new AppError(
            `Varian "${variant.label}" mereferensikan opsi yang tidak ada`,
            400,
          );
        }
        await tx.menuVariantOption.create({
          data: { menuVariantId: variantId, optionId },
        });
      }
    }

    // 4b. Varian lama yang sudah tidak ada lagi di isian baru -> dihapus. KECUALI
    //     kalau varian itu masih dipakai sebuah paket: dalam hal itu hapus ditolak
    //     dengan pesan ramah (bukan error teknis yang membingungkan).
    const removedVariantIds = existingVariants
      .map((v) => v.id)
      .filter((vid) => !matchedExistingIds.has(vid));
    if (removedVariantIds.length > 0) {
      await assertVariantsNotReferencedByPaket(tx, removedVariantIds);
      await tx.menuVariant.deleteMany({ where: { id: { in: removedVariantIds } } });
    }

    // 5. Buat komponen paket beserta pilihan-pilihannya (mis. slot "Pilih Ayam"
    //    dengan opsi Dada/Paha, masing-masing bisa punya tambahan harga).
    for (const comp of input.paketComponents) {
      const createdComp = await tx.paketComponent.create({
        data: {
          paketMenuId: baseId,
          kind: comp.kind,
          label: comp.label,
          qty: comp.qty,
          displayOrder: comp.displayOrder,
          targetMenuId: comp.targetMenuId,
          targetVariantId: comp.targetVariantId,
        },
      });
      for (const co of comp.choiceOptions) {
        await tx.paketChoiceOption.create({
          data: {
            paketComponentId: createdComp.id,
            label: co.label,
            targetMenuId: co.targetMenuId,
            targetVariantId: co.targetVariantId,
            upcharge: new Prisma.Decimal(co.upcharge),
          },
        });
      }
    }

    // Selesai semua langkah; serahkan nomor menunya keluar dari transaksi.
    return baseId;
  });

  // Mengembalikan: rincian lengkap menu yang baru saja disimpan (dengan modal,
  // karena yang menyimpan pasti pemilik) supaya layar langsung menampilkan hasilnya.
  return getMenuDetail(menuId, true);
}

/**
 * Membuat "kunci pengenal" untuk satu varian dari kombinasi pilihannya
 * (mis. Dada + Bakar). Kunci ini dipakai untuk mencocokkan varian baru dengan
 * varian lama saat menyimpan. Urutan pilihan tidak berpengaruh karena selalu
 * diurutkan dulu. Kalau varian tidak punya pilihan apa pun (kasus jarang),
 * pakai namanya sebagai kunci.
 *
 * Catatan: kalau nama kelompok/pilihan diubah, kuncinya ikut berubah sehingga
 * varian dianggap "baru" (nomornya berganti). Ini diterima, karena layar tidak
 * mengirim nomor varian yang tetap.
 */
function canonicalVariantKey(optionLabels: Record<string, string>, fallbackLabel: string): string {
  const entries = Object.entries(optionLabels);
  // Tidak punya pilihan apa pun -> pakai nama varian sebagai kunci.
  if (entries.length === 0) return `__label__:${fallbackLabel}`;
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Mengembalikan: kunci pengenal varian dalam bentuk teks.
  return JSON.stringify(entries);
}

// Mengambil varian-varian lama sebuah menu, lalu membentuk "kunci pengenal" tiap
// varian dari pilihan-pilihannya. Dipakai untuk mencocokkan saat menyimpan.
async function captureExistingVariants(
  tx: Prisma.TransactionClient,
  menuId: number,
): Promise<{ id: number; key: string }[]> {
  const rows = await tx.menuVariant.findMany({
    where: { menuId },
    include: { options: { include: { option: { include: { group: true } } } } },
  });
  // Mengembalikan: daftar { nomor varian, kunci pengenalnya }.
  return rows.map((v) => {
    const labels: Record<string, string> = {};
    for (const link of v.options) labels[link.option.group.name] = link.option.label;
    return { id: v.id, key: canonicalVariantKey(labels, v.label) };
  });
}

/**
 * Memeriksa apakah varian-varian yang mau dihapus masih dipakai oleh sebuah paket.
 * Kalau masih dipakai, hapus dibatalkan dan pemilik diberi pesan jelas berisi nama
 * paketnya, supaya tidak muncul error teknis yang membingungkan.
 */
async function assertVariantsNotReferencedByPaket(
  tx: Prisma.TransactionClient,
  variantIds: number[],
): Promise<void> {
  // Dicek satu per satu (tidak bersamaan), karena di dalam satu transaksi pemeriksaan
  // bersamaan tidak dijamin aman.
  const comps = await tx.paketComponent.findMany({
    where: { targetVariantId: { in: variantIds } },
    include: { paket: { select: { name: true } } },
  });
  const choices = await tx.paketChoiceOption.findMany({
    where: { targetVariantId: { in: variantIds } },
    include: { component: { include: { paket: { select: { name: true } } } } },
  });
  const paketNames = new Set<string>();
  for (const c of comps) paketNames.add(c.paket.name);
  for (const co of choices) paketNames.add(co.component.paket.name);
  if (paketNames.size > 0) {
    throw new AppError(
      `Varian tidak bisa dihapus karena masih dipakai paket: ${[...paketNames].join(', ')}. ` +
        `Lepaskan dulu varian itu dari paket tersebut.`,
      400,
    );
  }
}

/**
 * Memastikan semua menu/varian yang ditunjuk (target stok varian, isi paket, dsb.)
 * memang ada SEBELUM data disimpan. Kalau ada yang tidak ketemu, proses dihentikan
 * dengan pesan jelas. Dijalankan di dalam transaksi supaya kalau gagal, tidak ada
 * perubahan yang tersimpan setengah jadi.
 */
async function validateMenuReferences(
  tx: Prisma.TransactionClient,
  input: MenuUpsertInput,
): Promise<void> {
  const menuIds = new Set<number>();
  const variantIds = new Set<number>();

  // Pakai "tidak kosong" (bukan sekadar "bukan null") karena pemanggil tertentu
  // (mis. skrip bantu) bisa mengirim nilai kosong yang tidak boleh ikut dicek.
  for (const v of input.variants) {
    if (v.stockTargetMenuId != null) menuIds.add(v.stockTargetMenuId);
    if (v.costSourceMenuId != null) menuIds.add(v.costSourceMenuId);
  }
  for (const c of input.paketComponents) {
    if (c.targetMenuId != null) menuIds.add(c.targetMenuId);
    if (c.targetVariantId != null) variantIds.add(c.targetVariantId);
    for (const co of c.choiceOptions) {
      if (co.targetMenuId != null) menuIds.add(co.targetMenuId);
      if (co.targetVariantId != null) variantIds.add(co.targetVariantId);
    }
  }

  if (menuIds.size > 0) {
    const found = await tx.menu.findMany({
      where: { id: { in: [...menuIds] } },
      select: { id: true },
    });
    const foundSet = new Set(found.map((m) => m.id));
    const missing = [...menuIds].filter((mid) => !foundSet.has(mid));
    if (missing.length > 0) {
      throw new AppError(`Menu target tidak ditemukan: id ${missing.join(', ')}`, 400);
    }
  }

  if (variantIds.size > 0) {
    const found = await tx.menuVariant.findMany({
      where: { id: { in: [...variantIds] } },
      select: { id: true },
    });
    const foundSet = new Set(found.map((v) => v.id));
    const missing = [...variantIds].filter((vid) => !foundSet.has(vid));
    if (missing.length > 0) {
      throw new AppError(`Variant target tidak ditemukan: id ${missing.join(', ')}`, 400);
    }
  }
}

// ============================================================
// BAGIAN 6 — Cara lama menyimpan menu sederhana
// Dua fungsi di bawah (createMenu & updateMenu) adalah cara lama menyimpan menu
// sebelum ada varian/paket. SAAT INI TIDAK DIPAKAI di mana pun — penyimpanan
// menu sudah lewat upsertMenu (BAGIAN 5). Dibiarkan dulu sebagai cadangan.
// ============================================================

// Cara lama: membuat menu sederhana (tanpa varian/paket). Tidak dipakai lagi.
export async function createMenu(input: CreateMenuInput): Promise<MenuView> {
  const created = await prisma.$transaction(async (tx) => {
    const menu = await tx.menu.create({
      data: {
        name: input.name,
        category: input.category,
        price: new Prisma.Decimal(input.price),
        stockType: input.stockType,
        minStock: input.minStock ?? null,
        imageUrl: input.imageUrl ?? null,
        subOptions: input.subOptions === undefined ? Prisma.JsonNull : (input.subOptions as Prisma.InputJsonValue),
        isActive: input.isActive ?? true,
      },
    });
    if (input.stockType === StockType.portion) {
      await tx.portionStock.create({
        data: {
          menuId: menu.id,
          currentQty: 0,
          minStock: input.minStock ?? 0,
        },
      });
    }
    return menu.id;
  });
  // Mengembalikan: menu yang baru dibuat (bentuk ringkas).
  return getMenuById(created);
}

// Cara lama: mengubah menu sederhana. Tidak dipakai lagi (lihat catatan BAGIAN 6).
export async function updateMenu(id: number, input: UpdateMenuInput): Promise<MenuView> {
  const existing = await prisma.menu.findUnique({
    where: { id },
    include: { portionStock: true },
  });
  if (!existing) throw notFound('Menu');

  const nextStockType = input.stockType ?? existing.stockType;
  const nextMinStock = input.minStock ?? existing.minStock ?? 0;

  await prisma.$transaction(async (tx) => {
    const data: Prisma.MenuUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.category !== undefined) data.category = input.category;
    if (input.price !== undefined) data.price = new Prisma.Decimal(input.price);
    if (input.stockType !== undefined) data.stockType = input.stockType;
    if (input.minStock !== undefined) data.minStock = input.minStock;
    if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl;
    if (input.subOptions !== undefined) {
      data.subOptions =
        input.subOptions === null ? Prisma.JsonNull : (input.subOptions as Prisma.InputJsonValue);
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;

    await tx.menu.update({ where: { id }, data });

    // Samakan "kartu stok" kalau menu ini pakai stok porsi (atau baru beralih jadi porsi).
    if (nextStockType === StockType.portion) {
      if (existing.portionStock) {
        await tx.portionStock.update({
          where: { menuId: id },
          data: { minStock: nextMinStock },
        });
      } else {
        await tx.portionStock.create({
          data: {
            menuId: id,
            currentQty: 0,
            minStock: nextMinStock,
          },
        });
      }
    }
    // Kalau menu beralih dari porsi jadi bukan-porsi, kartu stoknya TIDAK dihapus
    // supaya riwayat lama tetap bisa dibaca untuk laporan. Stoknya juga tidak akan
    // berkurang lagi karena menu bukan-porsi memang dilewati saat pesanan dibuat.
  });

  // Mengembalikan: menu yang sudah diubah (bentuk ringkas).
  return getMenuById(id);
}

// ============================================================
// BAGIAN 7 — Nonaktifkan & aktifkan kembali menu
// "Nonaktif" hanya menyembunyikan menu dari kasir; datanya tidak dihapus, jadi
// bisa diaktifkan lagi kapan saja tanpa kehilangan riwayat.
// ============================================================

// Menyembunyikan menu dari kasir (tidak menghapus datanya).
export async function deactivateMenu(id: number): Promise<MenuView> {
  const existing = await prisma.menu.findUnique({ where: { id } });
  // Menu tidak ada -> hentikan dengan pesan "Menu tidak ditemukan".
  if (!existing) throw notFound('Menu');
  await prisma.menu.update({ where: { id }, data: { isActive: false } });
  // Mengembalikan: menu yang sudah dinonaktifkan (bentuk ringkas).
  return getMenuById(id);
}

// Menampilkan kembali menu yang tadinya disembunyikan. Dibuat fungsi tersendiri
// supaya jelas bedanya dengan mengubah isi menu yang lain.
export async function reactivateMenu(id: number): Promise<MenuView> {
  const existing = await prisma.menu.findUnique({ where: { id } });
  // Menu tidak ada -> hentikan dengan pesan "Menu tidak ditemukan".
  if (!existing) throw notFound('Menu');
  // Sudah aktif -> tidak perlu apa-apa, beri tahu lewat pesan.
  if (existing.isActive) {
    throw new AppError('Menu sudah aktif', 400);
  }
  await prisma.menu.update({ where: { id }, data: { isActive: true } });
  // Mengembalikan: menu yang sudah diaktifkan kembali (bentuk ringkas).
  return getMenuById(id);
}
