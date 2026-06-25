import type { Menu, CartItem } from '@/types'


// Inti yang perlu nempel: 
// resolveStockUsage = menu → daftar SKU, 
// reservedStockByMenu = total SKU di cart, 
// sisa layar = DB − reserved.


/** Hitung stok apa saja yang dipakai kalau 1 unit menu ini dipesan. Hasilnya daftar
 *  {menuId, qty} = SKU mana + berapa banyak. Menu biasa pakai dirinya sendiri; varian
 *  pakai stok varian terpilih; paket pakai stok tiap komponennya. Menu yang stoknya
 *  tidak dilacak disaring belakangan (oleh stockRemaining), bukan di sini. */
export function resolveStockUsage(
  menu: Menu,
  variantId?: number | null,
  paketChoices?: CartItem['paketChoices'],
  /** Untuk pilihan paket yang menunjuk ke sebuah VARIAN: peta "nama slot -> SKU stok
   *  varian itu". Diisi oleh jendela pemilih (yang tahu detail variannya). Kalau ada,
   *  dipakai sebagai target stok; kalau tidak, pakai target bawaan pilihan. */
  choiceVariantSkuByLabel?: Record<string, number>,
): { 
  menuId: number; qty: number }[] 
{
  // Pilihan paket bisa menunjuk LANGSUNG ke SKU porsi, ATAU ke sebuah VARIAN (stok
  // aslinya "satu langkah lagi"). Fungsi ini tidak membaca katalog, jadi langkah varian
  // itu diselesaikan oleh pemanggil (jendela pemilih) lalu dikirim lewat
  // choiceVariantSkuByLabel. Tanpa peta -> pakai target bawaan; server tetap jadi jaring
  // pengaman saat disimpan supaya stok tak pernah minus.
  if (menu.kind === 'paket' && menu.paketComponents) {
    const usages: { menuId: number; qty: number }[] = []
    for (const component of menu.paketComponents) {
      if (component.kind === 'fixed') {
        if (component.targetMenuId != null) {
          usages.push({
            menuId: component.targetMenuId,
            qty: component.qty,
          })
        }
      } else {
        const chosen = paketChoices?.[component.label]
        if (chosen != null) {
          // Pilihan menunjuk ke VARIAN: SKU stok aslinya ada "satu langkah lagi" di
          // varian itu. Jendela pemilih sudah menyelesaikannya dan mengirim lewat peta.
          // Tanpa peta -> pakai target bawaan (server tetap menjaga stok tak minus).
          const resolvedSku = choiceVariantSkuByLabel?.[component.label]
          if (resolvedSku != null) {
            usages.push({
              menuId: resolvedSku,
              qty: 1,
            })
          } else if (chosen.targetMenuId != null) {
            usages.push({
              menuId: chosen.targetMenuId,
              qty: 1,
            })
          }
        }
      }
    }
    return mergeUsage(usages)
  }
  if (menu.kind === 'variant' && variantId != null && menu.variants) {
    const target = menu.variants.find((variant) => variant.id === variantId)?.stockTargetMenuId ?? null
    if (target == null) {
      return []
    }
    return [
      {
        menuId: target,
        qty: 1,
      },
    ]
  }
  return [
    {
      menuId: menu.id,
      qty: 1,
    },
  ]
}

function mergeUsage(usages: { menuId: number; qty: number }[]): { menuId: number; qty: number }[] {
  const totals = new Map<number, number>()
  for (const usage of usages) {
    totals.set(usage.menuId, (totals.get(usage.menuId) ?? 0) + usage.qty)
  }
  return [...totals].map(([menuId, qty]) => ({ menuId, qty }))
}

/** Total tiap SKU yang sudah dipesan di keranjang (per menuId). */
export function reservedStockByMenu(items: CartItem[]): Record<number, number> {
  const reservedByMenu: Record<number, number> = {}
  for (const item of items) {
    for (const usage of item.stockUsage ?? []) {
      reservedByMenu[usage.menuId] = (reservedByMenu[usage.menuId] ?? 0) + usage.qty * item.qty
    }
  }
  return reservedByMenu
}

/** Sisa stok porsi setelah dikurangi yang sudah dipesan (`reserved`).
 *  null = menu ini stoknya tidak dilacak. */
export function stockRemaining(menu: Menu, reserved = 0): number | null {
  if (menu.stockType !== 'portion' || !menu.portionStock) return null
  return menu.portionStock.currentQty - reserved
}

/** true kalau menu dilacak stoknya DAN sisanya sudah 0 atau kurang. */
export function isSoldOut(menu: Menu, reserved = 0): boolean {
  const remaining = stockRemaining(menu, reserved)
  return remaining !== null && remaining <= 0
}

/** true kalau menambah 1 unit lagi (dengan pemakaian stok ini) akan melebihi stok SKU
 *  mana pun. Dipakai untuk mematikan tombol "+". Satu paket bisa memakai beberapa SKU
 *  sekaligus, jadi semua dicek; SKU yang stoknya tak dilacak tidak ikut membatasi. */
export function usageAtStockLimit(
  usage: { menuId: number; qty: number }[] | undefined,
  menuById: (id: number) => Menu | undefined,
  reserved: Record<number, number>,
): boolean {
  for (const target of usage ?? []) {
    const menu = menuById(target.menuId)
    if (!menu) continue
    const remaining = stockRemaining(menu, reserved[target.menuId] ?? 0)
    if (remaining !== null && remaining < target.qty) return true
  }
  return false
}
