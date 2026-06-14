import type { Menu, CartItem } from '@/types'

/** Konsumsi stok per 1 unit (mirror backend resolveStockTargets). Mengembalikan
 *  kandidat {menuId, qty}; target nonStock TIDAK difilter di sini (stockRemaining
 *  yang memfilter via katalog). Tidak butuh katalog. */
export function resolveStockUsage(
  menu: Menu,
  variantId?: number | null,
  paketChoices?: CartItem['paketChoices'],
  /** Map componentLabel -> SKU menuId untuk pilihan paket yang menarget VARIAN.
   *  Diisi picker (yang punya detail menu target -> variant.stockTargetMenuId).
   *  Bila ada dipakai sebagai target stok; bila tidak, fallback ke targetMenuId induk. */
  choiceVariantSkuByLabel?: Record<string, number>,
): { menuId: number; qty: number }[] {
  // Pilihan paket bisa menarget SKU porsi LANGSUNG (targetMenuId) ATAU sebuah VARIAN
  // (stok sebenarnya satu "hop" di variant.stockTargetMenuId). Fungsi ini catalog-free,
  // jadi hop varian diresolusi oleh pemanggil (picker) dan dioper via
  // choiceVariantSkuByLabel. Tanpa map -> fallback ke targetMenuId induk; backend
  // (resolveStockTargets, targetOf hop) tetap jaring pengaman saat submit.
  if (menu.kind === 'paket' && menu.paketComponents) {
    const usages: { menuId: number; qty: number }[] = []
    for (const component of menu.paketComponents) {
      if (component.kind === 'fixed') {
        if (component.targetMenuId != null) {
          usages.push({ menuId: component.targetMenuId, qty: component.qty })
        }
      } else {
        const chosen = paketChoices?.[component.label]
        if (chosen != null) {
          // Pilihan menarget VARIAN: SKU stok asli = stockTargetMenuId varian (satu
          // "hop" dari targetMenuId induk). Picker meresolusi hop + oper lewat map.
          // Tanpa map -> fallback targetMenuId induk (backend tetap jaga oversell).
          const resolvedSku = choiceVariantSkuByLabel?.[component.label]
          if (resolvedSku != null) {
            usages.push({ menuId: resolvedSku, qty: 1 })
          } else if (chosen.targetMenuId != null) {
            usages.push({ menuId: chosen.targetMenuId, qty: 1 })
          }
        }
      }
    }
    return mergeUsage(usages)
  }
  if (menu.kind === 'variant' && variantId != null && menu.variants) {
    const target = menu.variants.find((variant) => variant.id === variantId)?.stockTargetMenuId ?? null
    return target != null ? [{ menuId: target, qty: 1 }] : []
  }
  return [{ menuId: menu.id, qty: 1 }]
}

function mergeUsage(usages: { menuId: number; qty: number }[]): { menuId: number; qty: number }[] {
  const totals = new Map<number, number>()
  for (const usage of usages) {
    totals.set(usage.menuId, (totals.get(usage.menuId) ?? 0) + usage.qty)
  }
  return [...totals].map(([menuId, qty]) => ({ menuId, qty }))
}

/** Total stok yang sudah dipesan keranjang, per menuId target. */
export function reservedStockByMenu(items: CartItem[]): Record<number, number> {
  const reservedByMenu: Record<number, number> = {}
  for (const item of items) {
    for (const usage of item.stockUsage ?? []) {
      reservedByMenu[usage.menuId] = (reservedByMenu[usage.menuId] ?? 0) + usage.qty * item.qty
    }
  }
  return reservedByMenu
}

/** Sisa stok porsi setelah dikurangi `reserved`. null = menu tak di-track. */
export function stockRemaining(menu: Menu, reserved = 0): number | null {
  if (menu.stockType !== 'portion' || !menu.portionStock) return null
  return menu.portionStock.currentQty - reserved
}

/** true iff menu di-track DAN sisa <= 0. */
export function isSoldOut(menu: Menu, reserved = 0): boolean {
  const remaining = stockRemaining(menu, reserved)
  return remaining !== null && remaining <= 0
}

/** true jika menambah 1 unit lagi (dengan stockUsage ini) akan melebihi stok target
 *  MANA PUN. Dipakai cap tombol "+" di CartPanel — satu paket bisa makan beberapa
 *  target sekaligus, jadi cek semuanya; target nonStock (rem null) tidak membatasi. */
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
