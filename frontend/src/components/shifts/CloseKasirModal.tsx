// Modal "Tutup Kasir" — satu jendela yang otomatis menampilkan langkah yang tepat sesuai
// keadaan shift. Empat kemungkinan:
//   1. Tidak ada shift sama sekali       → ajak buka kasir dulu.
//   2. Shift masih terbuka               → tombol Tutup Shift dulu.
//   3. Shift sudah ditutup, belum disetor → form hitung uang fisik.
//   4. Hari ini sudah disetor            → tampilkan rinciannya (beres).
// Logika "shift mana yang diproses" + "tutup shift" diambil dari hook useSettlement,
// jadi modal ini cukup menampilkan.

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { CheckCircle, AlertCircle, Wallet } from 'lucide-react'
import { settlementService } from '@/services/settlementService'
import { useAuthStore } from '@/stores/authStore'
import { useSettlement } from '@/hooks/useSettlement'
import { formatShiftDate, cn } from '@/lib/utils'
import { Dialog, Button, Badge, Skeleton } from '@/design-system/primitives'
import { useToast } from '@/design-system/hooks/useToast'
import CloseShiftBlockedModal from '@/components/shifts/CloseShiftBlockedModal'
import BlindCountForm from '@/components/shifts/BlindCountForm'
import SettlementDetail from '@/components/shifts/SettlementDetail'

export default function CloseKasirModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const navigate = useNavigate()
  const {
    shiftsLoading,
    targetShift,
    handleCloseShift,
    isClosingShift,
    blockedGroups,
    setBlockedGroups,
  } = useSettlement()

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            onClose()
          }
        }}
        title="Tutup Kasir"
        description="Tutup shift, hitung uang fisik, lalu setor."
        size="lg"
      >
        {shiftsLoading && <Skeleton className="h-48" />}

        {/* 1. Tidak ada shift untuk disetor */}
        {!shiftsLoading && !targetShift && (
          <StepMessage
            icon={Wallet}
            tone="neutral"
            title="Tidak ada shift untuk disetor"
            message="Belum ada shift yang dibuka. Buka kasir dulu di Beranda."
            actionLabel="Ke Beranda"
            onAction={() => {
              onClose()
              navigate('/dashboard')
            }}
          />
        )}

        {/* 2. Shift masih terbuka → tutup dulu */}
        {!shiftsLoading && targetShift && !targetShift.closedAt && (
          <StepMessage
            icon={AlertCircle}
            tone="warning"
            title={
              targetShift.isOverdue
                ? `Shift ${formatShiftDate(targetShift.date)} · kasir ${targetShift.cashierName ?? '-'} belum ditutup`
                : `Shift ${targetShift.type ?? ''} masih aktif`
            }
            message={
              targetShift.isOverdue
                ? 'Tuntaskan semua pesanan yang belum dibayar, lalu tutup & setor shift ini sebelum mulai hari baru.'
                : 'Tutup shift dulu sebelum hitung setoran.'
            }
            actionLabel="Tutup Shift"
            onAction={handleCloseShift}
            actionLoading={isClosingShift}
          />
        )}

        {/* 3 & 4. Shift sudah ditutup → form hitung fisik / rincian kalau sudah disetor */}
        {!shiftsLoading && targetShift && targetShift.closedAt && (
          <SettlementFlow businessDate={targetShift.date} onDone={onClose} />
        )}
      </Dialog>

      {/* Kalau saat tutup shift masih ada pesanan terbuka, server menolak & mengirim
          daftarnya → tampilkan di modal terpisah ini. */}
      {blockedGroups && (
        <CloseShiftBlockedModal
          groups={blockedGroups}
          shiftDate={targetShift?.date}
          onClose={() => setBlockedGroups(null)}
        />
      )}
    </>
  )
}

// Isi modal saat shift sudah ditutup: ambil ringkasan (preview) hari itu. Kalau ternyata
// sudah pernah disetor → tampilkan rinciannya; kalau belum → tampilkan form hitung fisik.
function SettlementFlow({
  businessDate,
  onDone,
}: {
  businessDate: string
  onDone: () => void
}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const toast = useToast()

  const { data: preview, isLoading } = useQuery({
    queryKey: ['settlements', 'preview', businessDate],
    queryFn: () => settlementService.preview(businessDate),
    // Preview dihitung dari transaksi paid hari ini, tapi key-nya tidak ikut ter-invalidate
    // oleh pembayaran/void. 'always' memaksa hitung ulang tiap modal dibuka supaya angkanya
    // tidak basi.
    refetchOnMount: 'always',
  })

  const { data: existingSettlement } = useQuery({
    queryKey: ['settlement', 'byId', preview?.existingSettlementId],
    queryFn: () => settlementService.byId(preview!.existingSettlementId!),
    enabled: !!preview?.existingSettlementId,
  })

  const reviewMutation = useMutation({
    mutationFn: (id: number) => settlementService.review(id),
    onSuccess: () => {
      toast.success('Settlement di-review')
      queryClient.invalidateQueries({ queryKey: ['settlement'] })
      queryClient.invalidateQueries({ queryKey: ['settlements'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (isLoading || !preview) {
    return <Skeleton className="h-72" />
  }

  // Sudah pernah disetor hari ini → tampilkan rinciannya saja (beres).
  if (existingSettlement) {
    const isReviewed = existingSettlement.status === 'reviewed'
    const canReview = user?.role === 'owner' && existingSettlement.status === 'submitted'
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle
            className={cn('w-5 h-5', isReviewed ? 'text-success-600' : 'text-warning-600')}
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-title font-semibold text-neutral-900">
              Hari ini sudah disetor
            </h2>
            <p className="text-caption text-neutral-500">
              {existingSettlement.date} · {existingSettlement.cashierName}
            </p>
          </div>
          <Badge tone={isReviewed ? 'success' : 'warning'} size="md">
            {existingSettlement.status}
          </Badge>
        </div>

        <SettlementDetail settlement={existingSettlement} />

        {canReview && (
          <Button
            variant="primary"
            size="md"
            fullWidth
            onClick={() => reviewMutation.mutate(existingSettlement.id)}
            loading={reviewMutation.isPending}
          >
            Tandai Sudah Direview
          </Button>
        )}
      </div>
    )
  }

  // Belum disetor → form hitung fisik. Setelah berhasil setor → tutup modal.
  return <BlindCountForm preview={preview} onSuccess={onDone} />
}

// Kotak pesan + 1 tombol, dipakai untuk langkah "tidak ada shift" & "tutup shift dulu".
function StepMessage({
  icon: Icon,
  title,
  message,
  actionLabel,
  onAction,
  actionLoading,
  tone = 'warning',
}: {
  icon: typeof Wallet
  title: string
  message: string
  actionLabel: string
  onAction: () => void
  actionLoading?: boolean
  tone?: 'warning' | 'neutral'
}) {
  return (
    <div className="text-center py-4">
      <div
        className={cn(
          'w-14 h-14 rounded-full mx-auto mb-3 flex items-center justify-center',
          tone === 'warning' ? 'bg-warning-100 text-warning-700' : 'bg-neutral-100 text-neutral-600',
        )}
      >
        <Icon className="w-7 h-7" />
      </div>
      <h2 className="text-title font-semibold text-neutral-900 mb-1">{title}</h2>
      <p className="text-body-sm text-neutral-600 mb-4">{message}</p>
      <Button variant="primary" size="md" onClick={onAction} loading={actionLoading}>
        {actionLabel}
      </Button>
    </div>
  )
}
