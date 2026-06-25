// Pengambil detail satu menu (pola "penghubung bersama" seperti useStock).
//
// Tugasnya satu: ambil 1 menu LENGKAP dari server — menu beserta grup opsi + varian +
// komponen paketnya — yang biasanya TIDAK ikut di daftar menu ringkas.
//
// Kenapa dibuat hook sendiri: supaya jendela varian (dan pemilih paket di dalamnya)
// tidak masing-masing menulis kode ambil-data sendiri. Cukup panggil useMenuDetail(id),
// dan alamat penyimpanan sementaranya seragam di satu tempat (queryKeys.menuDetail).
//
// menuId  : id menu yang mau diambil detailnya.
// options : { enabled } — kalau false, pengambilan tidak jalan (mis. menu dari daftar
//           sudah lengkap, tak perlu ambil lagi). Default true.
//
// Hasil:
//   - menu      : Menu lengkap kalau sudah termuat, undefined kalau belum.
//   - isLoading : true selama proses ambil berjalan.

import { useQuery } from '@tanstack/react-query'
import { menuService } from '@/services/menuService'
import { queryKeys } from '@/lib/queryKeys'
import type { Menu } from '@/types'

export function useMenuDetail(
  menuId: number,
  options?: { enabled?: boolean },
): { menu: Menu | undefined; isLoading: boolean } {
  const isEnabled = options?.enabled ?? true
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.menuDetail(menuId),
    queryFn: () => menuService.detail(menuId),
    enabled: isEnabled,
  })
  return {
    menu: data,
    isLoading,
  }
}
