import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { X, ClipboardList, ArrowRight } from 'lucide-react'
import { settingsService } from '@/services/settingsService'
import { portionService } from '@/services/portionService'
import { useAuthStore } from '@/stores/authStore'
import { isAfterMorningStart } from '@/lib/shiftWindow'
import { Button } from '@/design-system/primitives'

const AUTO_HIDE_MS = 8000
const STORAGE_KEY = 'pos.opnameReminderDismissedDate'

// Tanggal kalender resto-local (YYYY-MM-DD) untuk kunci dismiss harian.
function restoToday(tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())
}

// Reminder toast (gaya sama dengan ShiftChangeReminder): muncul untuk KASIR & WAITER
// kalau stok opname belum dilakukan hari ini (dan sesi pagi sudah dimulai). Actionable
// (CTA → halaman Stok mode opname). Auto-hide ~8s (pause saat hover); tombol "Nanti"/X
// menyembunyikan untuk sisa hari ini (localStorage per tanggal). Hilang otomatis begitu
// opname tercatat (status di-refetch berkala).
export default function OpnameReminder() {
  const navigate = useNavigate()
  const role = useAuthStore((s) => s.user?.role)
  const enabled = role === 'cashier' || role === 'waiter'

  const settingsQ = useQuery({ queryKey: ['settings'], queryFn: settingsService.get, enabled })
  const statusQ = useQuery({
    queryKey: ['opname-status'],
    queryFn: () => portionService.opnameStatus(),
    enabled,
    refetchInterval: 60_000,
  })

  const [hidden, setHidden] = useState(false)
  const [paused, setPaused] = useState(false)

  const settings = settingsQ.data
  const today = settings ? restoToday(settings.timezone) : null
  const dismissedToday = today !== null && localStorage.getItem(STORAGE_KEY) === today

  const visible =
    enabled &&
    !!settings &&
    !!statusQ.data &&
    isAfterMorningStart(settings) &&
    !statusQ.data.doneToday &&
    !dismissedToday &&
    !hidden

  // Auto-hide setelah AUTO_HIDE_MS kecuali sedang di-hover.
  useEffect(() => {
    if (!visible || paused) return
    const t = setTimeout(() => setHidden(true), AUTO_HIDE_MS)
    return () => clearTimeout(t)
  }, [visible, paused])

  const dismissForToday = () => {
    if (today) localStorage.setItem(STORAGE_KEY, today)
    setHidden(true)
  }

  const goOpname = () => {
    setHidden(true)
    navigate('/stock?action=opname')
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="opname-reminder"
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          role="status"
          aria-live="polite"
          className="fixed right-3 z-50 w-[21rem] max-w-[calc(100vw-1.5rem)] rounded-xl bg-white border border-neutral-200/80 shadow-xl ring-1 ring-black/5"
          style={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
        >
          <div className="flex gap-3 p-4">
            <span className="relative shrink-0 mt-0.5 flex items-center justify-center w-9 h-9 rounded-full bg-primary-100 text-primary-700 ring-8 ring-primary-50">
              <ClipboardList className="w-5 h-5" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-semibold text-neutral-900">Stok opname belum dilakukan</p>
              <p className="text-caption text-neutral-600 mt-0.5">
                Belum ada opname stok porsi hari ini. Cocokkan stok sekarang.
              </p>
              <div className="mt-3 flex items-center gap-3">
                <Button size="sm" variant="primary" onClick={goOpname}>
                  <span className="flex items-center gap-1">
                    Opname Sekarang
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Button>
                <button
                  type="button"
                  onClick={dismissForToday}
                  className="text-caption font-medium text-neutral-500 hover:text-neutral-700"
                >
                  Nanti
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={dismissForToday}
              aria-label="Tutup"
              className="shrink-0 -mr-1.5 -mt-1.5 p-1 text-neutral-400 hover:text-neutral-600 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
