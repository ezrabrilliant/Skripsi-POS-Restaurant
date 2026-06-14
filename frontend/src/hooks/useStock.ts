// Satu-satunya pintu akses stok di POS.
//
// Hook ini baca daftar stok (termasuk SKU tersembunyi) + isi cart SEKALI, lalu
// menyediakan 3 fungsi siap pakai. Komponen POS (MenuGrid, CartPanel, picker varian,
// dan controller usePosData) cukup memanggil useStock() — tidak query stok / baca cart
// sendiri-sendiri lagi.
//
// lib/stock.ts TETAP berisi math murni. useStock cuma yang mengambil data lalu
// memanggil math itu (analogi Laravel: stock.ts = Service murni, useStock = yang
// mengambil data lalu memanggil Service).

import { useQuery } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { useCartStore } from '@/stores/cartStore'
import { queryKeys } from '@/lib/queryKeys'
import {
  reservedStockByMenu,
  stockRemaining,
  usageAtStockLimit,
  resolveStockUsage,
} from '@/lib/stock'
import type { Menu } from '@/types'

export function useStock() {
  // Daftar stok lengkap (termasuk SKU tersembunyi yang ditarget paket/varian).
  // Dipanggil di banyak komponen pun tetap 1 request, karena React Query
  // menyatukan berdasarkan queryKey yang sama.
  const { data: stockReferenceMenus = [] } = useQuery({
    queryKey: queryKeys.menusStockReference,
    queryFn: () => {
      return menuService.list(
        {
          activeOnly: true, 
          includeStock: true, 
          includeHidden: true 
        })
    },
  })

  // Total tiap SKU yang sudah dipesan di keranjang (termasuk lewat paket/varian).
  const cartItems = useCartStore((state) => {
    return state.items
  })
  const reservedByMenu = reservedStockByMenu(cartItems)

  function findStockMenu(menuId: number) {
    return stockReferenceMenus.find((menu) => {
      return menu.id === menuId
    })
  }

  // Sisa stok 1 SKU SETELAH dikurangi yang sudah di keranjang. null = tidak di-track.
  function remainingForMenu(menuId: number) {
    const menu = findStockMenu(menuId)
    if (!menu) {
      return null
    }
    const reservedQuantity = reservedByMenu[menuId] ?? 0
    const remaining = stockRemaining(menu, reservedQuantity)
    if (remaining === null) {
      return null
    }
    // Jangan tampilkan negatif (bisa kejadian kalau stok keburu diabisin user lain).
    return Math.max(0, remaining)
  }

  // true kalau menambah 1 unit (dengan pemakaian stok ini) akan menembus stok
  // target mana pun. Dipakai untuk menonaktifkan tombol "+" dan menahan penambahan.
  function isAtStockLimit(usage: { menuId: number; qty: number }[] | undefined) {
    return usageAtStockLimit(usage, findStockMenu, reservedByMenu)
  }

  // true kalau menu (simple/varian/paket) sudah habis. Dipakai menonaktifkan kartu menu.
  function isMenuSoldOut(menu: Menu) {
    return isAtStockLimit(resolveStockUsage(menu))
  }

  // Nama target SKU dalam `usage` yang stoknya KURANG: yang dipesan keranjang
  // melebihi stok yang ada (sisa MINUS). Beda dari isAtStockLimit yang true juga
  // saat pas-pasan; ini hanya true kalau benar-benar over (mis. stok keburu
  // diabisin user lain). Dipakai CartPanel untuk menandai baris yang perlu dihapus.
  function shortageNames(usage: { menuId: number; qty: number }[] | undefined) {
    const names: string[] = []
    for (const target of usage ?? []) {
      const menu = findStockMenu(target.menuId)
      if (!menu) {
        continue
      }
      const reservedQuantity = reservedByMenu[target.menuId] ?? 0
      const remaining = stockRemaining(menu, reservedQuantity)
      if (remaining !== null && remaining < 0) {
        names.push(menu.name)
      }
    }
    return names
  }

  return {
    remainingForMenu,
    isAtStockLimit,
    isMenuSoldOut,
    shortageNames,
  }
}
