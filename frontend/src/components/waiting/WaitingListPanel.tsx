// Panel daftar tunggu meja di POS (di bawah pemilih meja). VIEW saja — data & aksi lewat
// hook useWaitingList; hitungan meja kosong lewat lib/waiting.
//
// Tombol "Daftar Tunggu (N)" membuka laci geser berisi: form Tambah Antrian + daftar
// pelanggan yang menunggu. Tiap baris punya tombol Panggil (dudukkan ke meja kosong
// pertama, lalu siap input pesanan) dan Batal (pelanggan pergi). Tombol ditonjolkan
// saat semua meja penuh.

import { useState } from 'react'
import { Clock, UserPlus, Users, Trash2 } from 'lucide-react'
import { Button, Input, Badge, Sheet, EmptyState } from '@/design-system/primitives'
import { useIsMobile } from '@/design-system/hooks/useMediaQuery'
import { useToast } from '@/design-system/hooks/useToast'
import { relativeTime } from '@/lib/relativeTime'
import { freeTableNumbers, areAllTablesFull } from '@/lib/waiting'
import { useWaitingList } from '@/features/waiting/useWaitingList'

interface WaitingListPanelProps {
  totalTables: number
  occupiedTables: Set<number>
  partialPaidTables: Set<number>
  mergedAwayTables: Set<number>
  /** Pilih sebuah meja di POS (= setTableNumber). Dipakai saat "Panggil". */
  onSelectTable: (tableNumber: number) => void
}

export default function WaitingListPanel({
  totalTables,
  occupiedTables,
  partialPaidTables,
  mergedAwayTables,
  onSelectTable,
}: WaitingListPanelProps) {
  const isMobile = useIsMobile()
  const waiting = useWaitingList()
  const [sheetOpen, setSheetOpen] = useState(false)

  const freeTables = freeTableNumbers(
    totalTables,
    occupiedTables,
    partialPaidTables,
    mergedAwayTables,
  )
  const allFull = areAllTablesFull(totalTables, occupiedTables, partialPaidTables, mergedAwayTables)
  // Meja kosong pertama yang dipakai saat "Panggil". null = semua meja penuh.
  const firstFreeTable = freeTables[0] ?? null

  // Dudukkan satu antrian ke meja kosong pertama, lalu pilih meja itu di POS (siap input
  // pesanan) dan tutup laci. Tombol Panggil sudah dimatikan saat tidak ada meja kosong.
  const handlePanggil = async (entryId: number) => {
    if (firstFreeTable === null) return
    try {
      await waiting.seat(entryId, firstFreeTable)
      onSelectTable(firstFreeTable)
      setSheetOpen(false)
    } catch {
      // Pesan error sudah ditampilkan oleh hook.
    }
  }

  return (
    <div className="mt-3 space-y-2">
      {/* Tombol pembuka laci daftar tunggu. */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className={
          allFull
            ? 'w-full flex items-center justify-between gap-2 rounded-lg border border-warning-300 bg-warning-50 px-3 py-2 text-body-sm font-medium text-warning-800 hover:bg-warning-100'
            : 'w-full flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-body-sm font-medium text-neutral-700 hover:bg-neutral-50'
        }
      >
        <span className="inline-flex items-center gap-2">
          <Clock className="w-4 h-4" />
          {allFull ? 'Daftar Tunggu' : 'Daftar Tunggu'}
        </span>
        {waiting.entries.length > 0 && (
          <Badge tone={allFull ? 'warning' : 'neutral'} size="sm">
            {waiting.entries.length}
          </Badge>
        )}
      </button>

      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Daftar Tunggu"
        description="Catat pelanggan yang menunggu meja. Saat ada meja kosong, tekan Panggil untuk mendudukkannya."
        side={isMobile ? 'bottom' : 'right'}
        height={isMobile ? '85vh' : 'auto'}
      >
        <div className="px-4 py-3 sm:px-5 space-y-4">
          <WaitingAddForm onAdd={waiting.add} isAdding={waiting.addPending} />

          {waiting.entries.length === 0 ? (
            <EmptyState
              title="Belum ada antrian"
              description="Tambah pelanggan yang menunggu di atas."
              compact
            />
          ) : (
            <>
              {firstFreeTable === null && (
                <p className="text-caption text-neutral-500">
                  Semua meja penuh, tunggu pelanggan lain selesai atau batalkan antrian.
                </p>
              )}
              <ul className="divide-y divide-neutral-100">
                {waiting.entries.map((entry, index) => (
                  <li key={entry.id} className="py-2.5 flex items-center gap-3">
                    <span className="w-6 text-center text-body-sm font-semibold text-neutral-400 tabular-nums">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-medium text-neutral-900 truncate">{entry.name}</p>
                      <p className="text-caption text-neutral-500 inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {entry.partySize} org · {relativeTime(entry.createdAt)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handlePanggil(entry.id)}
                        disabled={firstFreeTable === null || waiting.seatPending}
                      >
                        Panggil
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => waiting.cancel(entry.id)}
                        disabled={waiting.cancelPending}
                        className="text-danger-700 hover:bg-danger-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Sheet>
    </div>
  )
}

// Batas atas jumlah orang per satu antrian = total kapasitas kursi resto (9 meja = 40 kursi,
// lihat daftar kapasitas meja di TablesPage). Sekadar pagar agar input tetap masuk akal.
const MAX_PARTY_SIZE = 40

// Form tambah antrian (sub-komponen view murni). Validasi sederhana lalu panggil onAdd.
function WaitingAddForm({
  onAdd,
  isAdding,
}: {
  onAdd: (payload: { name: string; partySize: number; note?: string }) => Promise<unknown>
  isAdding: boolean
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [partySize, setPartySize] = useState('2')
  const [note, setNote] = useState('')

  const handleSubmit = async () => {
    const trimmedName = name.trim()
    const partySizeNumber = Number(partySize)
    if (!trimmedName) {
      toast.error('Nama wajib diisi')
      return
    }
    if (!Number.isInteger(partySizeNumber) || partySizeNumber < 1) {
      toast.error('Jumlah orang minimal 1')
      return
    }
    if (partySizeNumber > MAX_PARTY_SIZE) {
      toast.error(`Jumlah orang maksimal ${MAX_PARTY_SIZE}`)
      return
    }
    try {
      await onAdd({ name: trimmedName, partySize: partySizeNumber, note: note.trim() || undefined })
      setName('')
      setPartySize('2')
      setNote('')
    } catch {
      // Pesan error server sudah ditampilkan oleh hook.
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-neutral-200 p-3">
      <p className="text-label text-neutral-600">Tambah Antrian</p>
      <div className="flex gap-2">
        <Input
          label="Nama pelanggan"
          hideLabel
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nama pelanggan"
          containerClassName="flex-1"
          autoFocus
        />
        <Input
          label="Jumlah orang"
          hideLabel
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_PARTY_SIZE}
          value={partySize}
          onChange={(event) => {
            // Ambil angkanya saja, lalu jepit ke maksimal 40 saat diketik (4444 → 40).
            const digitsOnly = event.target.value.replace(/[^0-9]/g, '')
            if (digitsOnly === '') {
              setPartySize('')
              return
            }
            const clampedToMax = Math.min(Number(digitsOnly), MAX_PARTY_SIZE)
            setPartySize(String(clampedToMax))
          }}
          placeholder="Org"
          containerClassName="w-20"
          className="text-center tabular-nums"
        />
      </div>
      <Input
        label="Catatan (opsional)"
        hideLabel
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Catatan (opsional)"
      />
      <Button
        variant="primary"
        size="md"
        fullWidth
        onClick={handleSubmit}
        loading={isAdding}
        leftIcon={<UserPlus className="w-4 h-4" />}
      >
        Tambah ke Antrian
      </Button>
    </div>
  )
}
