// Data untuk pengingat opname (toast yang muncul untuk kasir/waiter kalau stok belum
// di-opname hari ini). Hook ini hanya mengambil DATA: pengaturan resto (untuk zona waktu
// & jam mulai pagi) + status "sudah opname hari ini?". Logika tampilan (kapan muncul,
// auto-hide, tombol Nanti) tetap di komponen OpnameReminder.

import { useQuery } from '@tanstack/react-query'
import { settingsService } from '@/services/settingsService'
import { portionService } from '@/services/portionService'
import { queryKeys } from '@/lib/queryKeys'
import { useAuthStore } from '@/stores/authStore'

export function useOpnameReminder() {
  const role = useAuthStore((state) => state.user?.role)
  // Pengingat hanya untuk kasir & waiter (owner tidak diganggu).
  const enabled = role === 'cashier' || role === 'waiter'

  const { data: settings } = useQuery({
    queryKey: queryKeys.appSettings,
    queryFn: settingsService.get,
    enabled,
  })

  const { data: opnameStatus } = useQuery({
    queryKey: queryKeys.opnameStatus,
    queryFn: () => portionService.opnameStatus(),
    enabled,
    // Cek ulang berkala supaya toast hilang sendiri begitu opname tercatat.
    refetchInterval: 60_000,
  })

  return {
    enabled,
    settings,
    opnameStatus,
  }
}
