// Satu-satunya pintu akses stok di halaman Kasir (POS).
//
// "SKU" = satu jenis stok/bahan yang dihitung (mis. "Ayam potong", "Teh celup").
// Satu menu bisa memakai beberapa SKU (lewat varian/paket).
//
// Hook ini membaca daftar stok (termasuk SKU yang disembunyikan dari kasir) + isi
// keranjang SEKALI, lalu menyediakan 4 fungsi siap pakai. Komponen POS (MenuGrid,
// CartPanel, jendela varian, dan otak halaman usePosData) cukup memanggil useStock()
// — tidak perlu mengambil data stok / membaca keranjang sendiri-sendiri.
//
// Pembagian tugas: lib/stock.ts = hitungan murni (cuma main angka). useStock = yang
// mengambil data lalu memanggil hitungan itu. (Analogi Laravel: stock.ts seperti
// Service, useStock yang menyiapkan datanya.)

// useStock membungkusnya jadi satu component: MenuGrid, CartPanel, dan usePosData baca stok dari sumber yang sama dan konsisten.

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
  // Daftar stok lengkap (termasuk SKU tersembunyi yang dipakai paket/varian).
  // Dipanggil di banyak komponen pun tetap jadi 1 permintaan ke server, karena
  // React Query menggabungkannya (kunci cache-nya sama).
  const { 
    data: stockReferenceMenus = [] 
  } = 
  useQuery({
    queryKey: queryKeys.menusStockReference,
    queryFn: () => {
      return menuService.list({
        activeOnly: true,
        includeStock: true,
        includeHidden: true,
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
    // memanggil function stockRemaining untuk mengurangi 
    // sisa stok setelah yang sudah dipesan di keranjang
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
