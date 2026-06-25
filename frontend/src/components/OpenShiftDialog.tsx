// Jendela "Buka Kasir" yang berdiri sendiri. Dipakai Beranda Kasir & halaman POS saat
// kasir login tapi belum ada shift yang terbuka. Hanya untuk kasir (pemanggil yang
// memastikan perannya).
//
// Tipe shift yang boleh dibuka mengikuti jam operasional yang diatur pemilik (server
// tetap penentu akhir). Kalau sudah ada shift terbuka, jendela ini berubah jadi alur
// SERAH-TERIMA: tutup shift berjalan dulu, lalu buka shift baru.

import { Sun, Moon } from 'lucide-react'
import { useOpenShift } from '@/hooks/useOpenShift'
import type { Shift } from '@/types'
import { cn } from '@/lib/utils'
import { Dialog, Button, Input } from '@/design-system/primitives'

export interface OpenShiftDialogProps {
  onClose: () => void
  onSuccess: () => void
  /** Shift aktif (kasir manapun) system-wide. Saat ada isinya, dialog jadi alur
   * serah-terima: tutup shift berjalan dulu lalu buka shift baru. */
  activeShifts?: Shift[]
}

export default function OpenShiftDialog({ onClose, onSuccess, activeShifts = [] }: OpenShiftDialogProps) {
  // Semua "otak" buka kasir / serah-terima ada di connector useOpenShift. Dialog ini
  // hanya menampilkan + meneruskan klik.
  const shift = useOpenShift(activeShifts, onSuccess)

  // Tombol bawah: saat memuat → nonaktif; selain itu tombol Buka Kasir / Serah-terima.
  const footer = shift.settingsLoading ? (
    <Button variant="primary" size="md" fullWidth disabled>
      Memuat…
    </Button>
  ) : (
    <Button
      type="submit"
      form="open-shift-form"
      variant="primary"
      size="md"
      fullWidth
      loading={shift.isSubmitting}
      disabled={shift.submitDisabled}
    >
      {shift.hasOpenShift
        ? `Serah-terima: tutup & buka ${shift.type === 'pagi' ? 'Pagi' : 'Malam'}`
        : 'Buka Kasir'}
    </Button>
  )

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={shift.hasOpenShift ? 'Serah-terima Kasir' : 'Buka Kasir'}
      description={
        shift.hasOpenShift
          ? 'Tutup shift berjalan lalu buka shift baru dengan modal awal cash.'
          : 'Pilih shift dan input modal awal cash.'
      }
      size="sm"
      preventOutsideClose={shift.isSubmitting}
      footer={footer}
    >
      <form id="open-shift-form" onSubmit={shift.handleSubmit} className="space-y-4">
        {shift.settingsLoading ? (
          <div className="space-y-3" aria-busy>
            <div className="h-4 w-24 rounded bg-neutral-100" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-[52px] rounded-lg bg-neutral-100" />
              <div className="h-[52px] rounded-lg bg-neutral-100" />
            </div>
            <div className="h-10 rounded-lg bg-neutral-100" />
          </div>
        ) : (
          <>
            <div>
              <p className="text-label text-neutral-700 mb-2">Tipe Shift</p>
              <div className="grid grid-cols-2 gap-2">
                {(['pagi', 'malam'] as const).map((shiftType) => {
                  const Icon = shiftType === 'pagi' ? Sun : Moon
                  const active = shift.type === shiftType
                  const selectable = shift.typeSelectable(shiftType)
                  const reason = shift.disabledReason(shiftType)
                  return (
                    <button
                      key={shiftType}
                      type="button"
                      onClick={() => selectable && shift.setType(shiftType)}
                      disabled={!selectable}
                      title={reason}
                      aria-pressed={active}
                      aria-disabled={!selectable}
                      className={cn(
                        'min-h-[52px] flex flex-col items-center justify-center gap-0.5 px-3 rounded-lg border text-body-sm font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                        !selectable
                          ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed opacity-60'
                          : active
                            ? 'bg-primary-50 border-primary-500 text-primary-800 ring-1 ring-primary-500/40'
                            : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4" />
                        {shiftType === 'pagi' ? 'Pagi' : 'Malam'}
                      </div>
                      {reason && (
                        <span className="text-caption text-neutral-500 truncate max-w-full">{reason}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {shift.settingsLoaded && !shift.anyOpenable && !shift.hasOpenShift ? (
              <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-body-sm text-neutral-600">
                Di luar jam operasional - tidak ada shift yang bisa dibuka sekarang.
              </p>
            ) : null}

            <Input
              label="Modal Awal (Rp)"
              type="number"
              inputMode="numeric"
              value={shift.openingCash}
              onChange={(event) => shift.setOpeningCash(event.target.value)}
              min={0}
              step={1000}
              placeholder="125000"
              autoFocus
              required
              helper={
                shift.hasShiftToday
                  ? 'Lanjut dari laci hari ini / edit kalau perlu koreksi.'
                  : 'Total uang cash di laci sebelum mulai shift.'
              }
            />
          </>
        )}
      </form>
    </Dialog>
  )
}
