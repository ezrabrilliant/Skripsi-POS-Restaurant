// VariantPickerModal — jendela untuk memilih varian/paket sebuah menu.
//
// Tampilannya menyesuaikan jenis menu:
//   - "varian": tampilkan grup-grup pilihan (mis. Bagian: Dada/Paha, Cara masak:
//     Goreng/Bakar). Pilih 1 per grup; kombinasinya menentukan varian + harganya. Grup
//     yang tidak mempengaruhi varian (mis. Suhu: Panas/Dingin) hanya dicatat sebagai
//     preferensi. Tombol simpan aktif setelah semua grup terisi & ada varian yang cocok.
//   - "paket": komponen tetap ditampilkan apa adanya; tiap slot pilihan = satu grup.
//     Kalau opsi slot mengarah ke menu varian, buka jendela varian KECIL (nested) untuk
//     memilih variannya. Hasilnya: pilihan per slot.
//   - "biasa": jarang dibuka; kalau dibuka, langsung konfirmasi.
//
// Kalau data pilihan menu belum lengkap, diambil dulu lewat hook useMenuDetail.

import { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import type { Menu, MenuVariant, TransactionItem } from '@/types'
import { resolveStockUsage } from '@/lib/stock'
import { useStock } from '@/hooks/useStock'
import { useMenuDetail } from '@/hooks/useMenuDetail'
import { formatCurrency, cn } from '@/lib/utils'
import { Dialog, Button, Skeleton } from '@/design-system/primitives'

/** Hasil pilihan dari jendela ini, dikirim ke halaman (lalu masuk keranjang). */
export interface VariantPickResult {
  menuId: number
  /** Harga per unit untuk baris keranjang (varian = harga varian; paket = harga dasar; biasa = harga menu). */
  unitPrice: number
  /** Teks yang tampil di baris keranjang. */
  displayLabel: string
  /** Diisi untuk menu varian. */
  variantId?: number | null
  variantLabel?: string | null
  /** Diisi untuk menu paket - satu entri per slot pilihan. */
  paketChoices?: Record<
    string,
    { targetMenuId: number; variantId?: number | null; chosenLabel: string }
  >
  /** Preferensi (grup yang tidak mempengaruhi varian, mis. suhu). */
  preferences?: { groupLabel: string; chosenLabel: string }[]
  /** Pemakaian stok per unit (untuk menjaga stok tak minus). */
  stockUsage?: { menuId: number; qty: number }[]
}

interface Props {
  menu: Menu
  onConfirm: (result: VariantPickResult) => void
  onClose: () => void
  /** Item tersimpan yang sedang diedit -> dipakai mengisi pilihan awal. */
  initialItem?: TransactionItem
  /** Teks tombol konfirmasi. Default "Tambah ke Pesanan"; saat edit "Simpan Perubahan". */
  confirmLabel?: string
}

/** Cek apakah data pilihan (grup opsi + varian + komponen paket) sudah ikut di menu. */
function hasCatalog(menu: Menu): boolean {
  return (
    menu.optionGroups !== undefined &&
    menu.variants !== undefined &&
    menu.paketComponents !== undefined
  )
}

export default function VariantPickerModal({ menu, onConfirm, onClose, initialItem, confirmLabel }: Props) {
  // Kalau menu dari daftar belum membawa data pilihan, ambil detailnya. Biasanya sudah
  // ada -> query dimatikan, langsung pakai menu yang dioper.
  const needsFetch = !hasCatalog(menu)
  const { menu: fetchedMenu, isLoading } = useMenuDetail(menu.id, { enabled: needsFetch })

  const resolved = needsFetch ? fetchedMenu : menu

  // Semua jalur konfirmasi lewat sini supaya pemakaian stok (stockUsage) selalu terisi.
  const handleConfirm = (result: VariantPickResult) =>
    onConfirm({
      ...result,
      // Paket sudah menghitung stockUsage sendiri (tahu SKU variannya) -> pakai apa adanya.
      // Jalur varian/biasa belum -> hitung di sini dari detail menu.
      stockUsage:
        result.stockUsage ??
        (resolved
          ? resolveStockUsage(resolved, result.variantId ?? null, result.paketChoices ?? null)
          : undefined),
    })

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={menu.name}
      description={
        <span className="tabular-nums">
          {formatCurrency(menu.price)}
          {menu.kind === 'paket' ? ' · Paket' : menu.kind === 'variant' ? ' · Varian' : ''}
        </span>
      }
      size="md"
    >
      {needsFetch && isLoading ? (
        <div className="space-y-3 py-2">
          <Skeleton className="h-5 w-32" rounded="md" />
          <Skeleton className="h-11 w-full" rounded="lg" />
          <Skeleton className="h-11 w-full" rounded="lg" />
        </div>
      ) : !resolved ? (
        <p className="text-body-sm text-neutral-600 py-4">Gagal memuat detail menu.</p>
      ) : (
        <PickerBody menu={resolved} onConfirm={handleConfirm} onClose={onClose} initialItem={initialItem} confirmLabel={confirmLabel} />
      )}
    </Dialog>
  )
}

// ============================================================
// PickerBody - digambar setelah data pilihan menu tersedia.
// Tombol konfirmasi ditaruh di dalam body (bukan footer Dialog) supaya bisa
// aktif/nonaktif mengikuti pilihan yang sedang dibuat.
// ============================================================

function PickerBody({
  menu,
  onConfirm,
  onClose,
  initialItem,
  confirmLabel,
}: {
  menu: Menu
  onConfirm: (result: VariantPickResult) => void
  onClose: () => void
  initialItem?: TransactionItem
  confirmLabel?: string
}) {
  if (menu.kind === 'variant') {
    return <VariantPicker menu={menu} onConfirm={onConfirm} initialItem={initialItem} confirmLabel={confirmLabel} />
  }
  if (menu.kind === 'paket') {
    return <PaketPicker menu={menu} onConfirm={onConfirm} initialItem={initialItem} confirmLabel={confirmLabel} />
  }
  // biasa - jarang dibuka. Langsung konfirmasi.
  return (
    <div className="space-y-4">
      <p className="text-body-sm text-neutral-600">
        Menu ini tidak punya pilihan tambahan.
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="md" fullWidth onClick={onClose}>
          Batal
        </Button>
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={() =>
            onConfirm({
              menuId: menu.id,
              unitPrice: menu.price,
              displayLabel: menu.name,
            })
          }
           className={cn("text-white")}
        >
          {confirmLabel ?? 'Tambah ke Pesanan'}
        </Button>
      </div>
    </div>
  )
}

// ============================================================
// OptionGrid - kumpulan tombol pilihan untuk satu grup.
// ============================================================

function OptionGrid({
  options,
  selectedKey,
  onSelect,
}: {
  // stock = sisa stok pilihan (null = tidak dilacak / tidak dibatasi).
  // disabled = pilihan tak bisa dipilih (mis. stok habis).
  options: { key: string; label: string; sub?: string; stock?: number | null; disabled?: boolean }[]
  selectedKey: string | null
  onSelect: (key: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isActive = selectedKey === option.key
        const isSoldOut = option.disabled === true
        return (
          <button
            key={option.key}
            type="button"
            disabled={isSoldOut}
            onClick={() => onSelect(option.key)}
            aria-pressed={isActive}
            className={cn(
              'min-h-[44px] px-4 py-2 rounded-lg border text-body-sm font-medium transition-colors text-left',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
              isSoldOut
                ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                : isActive
                  ? 'bg-primary-50 border-primary-500 text-primary-800 ring-1 ring-primary-500/40'
                  : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100',
            )}
          >
            <span>
              {option.label}
              {option.stock != null && (
                <span className="tabular-nums font-normal"> [{option.stock}]</span>
              )}
            </span>
            {(isSoldOut || option.sub) && (
              <span
                className={cn(
                  'block text-caption font-normal tabular-nums',
                  isSoldOut ? 'text-warning-600' : 'text-neutral-500',
                )}
              >
                {isSoldOut ? 'Habis' : option.sub}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

// ============================================================
// VariantPicker - untuk menu jenis "varian".
// ============================================================

function VariantPicker({
  menu,
  onConfirm,
  initialItem,
  confirmLabel,
}: {
  menu: Menu
  onConfirm: (result: VariantPickResult) => void
  initialItem?: TransactionItem
  confirmLabel?: string
}) {
  const groups = useMemo(
    () => [...(menu.optionGroups ?? [])].sort((groupA, groupB) => groupA.displayOrder - groupB.displayOrder),
    [menu.optionGroups],
  )
  // Varian nonaktif tidak ikut dipilih/dicocokkan.
  const variants = useMemo(
    () => (menu.variants ?? []).filter((variant) => variant.isActive !== false),
    [menu.variants],
  )

  const stock = useStock()
  // Sisa stok 1 varian (lewat SKU stoknya), sudah dikurangi isi keranjang.
  // null = tidak dibatasi (stok tak dilacak / tidak ada).
  const variantRemaining = (variant: MenuVariant): number | null => {
    if (variant.stockTargetMenuId == null) {
      return null
    }
    return stock.remainingForMenu(variant.stockTargetMenuId)
  }

  // Isi pilihan awal dari item yang sedang diedit: grup penentu varian diisi dari varian
  // tersimpan; grup preferensi dari catatan pilihan (cocokkan nama grup + label opsi).
  // Dihitung sekali saat jendela dibuka.
  const initialSelection = useMemo<Record<number, number>>(() => {
    const selectionByGroupId: Record<number, number> = {}
    if (!initialItem) return selectionByGroupId
    const groupIdByOptionId = new Map<number, number>()
    for (const group of groups) {
      for (const option of group.options) {
        groupIdByOptionId.set(option.id, group.id)
      }
    }
    const initialVariant = variants.find((variant) => variant.id === initialItem.variantId)
    if (initialVariant) {
      for (const optionId of initialVariant.optionIds) {
        const groupId = groupIdByOptionId.get(optionId)
        if (groupId !== undefined) {
          selectionByGroupId[groupId] = optionId
        }
      }
    }
    for (const savedSelection of initialItem.selections ?? []) {
      if (!savedSelection.isPreference) {
        continue
      }
      const group = groups.find((candidate) => candidate.name === savedSelection.groupOrSlotLabel)
      if (!group) {
        continue
      }
      const option = group.options.find((candidate) => candidate.label === savedSelection.chosenLabel)
      if (option) {
        selectionByGroupId[group.id] = option.id
      }
    }
    return selectionByGroupId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // selection: { groupId -> optionId }
  const [selection, setSelection] = useState<Record<number, number>>(initialSelection)

  const handleSelect = (groupId: number, optionId: number) => {
    setSelection((previousSelection) => ({ ...previousSelection, [groupId]: optionId }))
  }

  // Cari varian yang cocok: kumpulan opsi terpilih dari grup penentu varian harus
  // SAMA PERSIS dengan daftar opsi milik suatu varian.
  const matchedVariant: MenuVariant | null = useMemo(() => {
    const variantGroups = groups.filter((group) => group.affectsVariant)
    // Semua grup affectsVariant harus sudah dipilih.
    if (variantGroups.some((group) => selection[group.id] === undefined)) {
      return null
    }
    const chosenIds = variantGroups
      .map((group) => selection[group.id]!)
      .slice()
      .sort((optionIdA, optionIdB) => optionIdA - optionIdB)
    return (
      variants.find((variant) => {
        if (variant.optionIds.length !== chosenIds.length) {
          return false
        }
        const sorted = [...variant.optionIds].sort((optionIdA, optionIdB) => optionIdA - optionIdB)
        return sorted.every((id, index) => id === chosenIds[index])
      }) ?? null
    )
  }, [groups, variants, selection])

  // Preferensi dari grup yang tidak mempengaruhi varian.
  const preferences = useMemo(() => {
    return groups
      .filter((group) => !group.affectsVariant)
      .map((group) => {
        const optionId = selection[group.id]
        const option = group.options.find((candidate) => candidate.id === optionId)
        if (!option) {
          return null
        }
        return {
          groupLabel: group.name,
          chosenLabel: option.label,
        }
      })
      .filter((preference): preference is { groupLabel: string; chosenLabel: string } => preference !== null)
  }, [groups, selection])

  // Semua grup (variant + preference) harus terisi (kalau punya opsi).
  const allGroupsChosen = groups.every(
    (group) => group.options.length === 0 || selection[group.id] !== undefined,
  )
  // Pengaman stok: varian hasil pilihan tak boleh habis. Ini juga menangkap varian
  // multi-grup yang sisa stoknya tak bisa dicek per-opsi di bawah.
  const matchedRemaining = matchedVariant ? variantRemaining(matchedVariant) : null
  const matchedSoldOut = matchedRemaining !== null && matchedRemaining <= 0
  const canConfirm = allGroupsChosen && matchedVariant !== null && !matchedSoldOut

  // Sisa stok per-opsi HANYA untuk grup-varian tunggal (1 opsi = 1 varian). Kombinasi
  // banyak grup tak bisa dipetakan per-opsi -> diserahkan ke pengaman tombol di atas.
  const affectsVariantGroups = groups.filter((group) => group.affectsVariant)
  const singleVariantGroupId = affectsVariantGroups.length === 1 ? affectsVariantGroups[0]!.id : null
  const optionRemaining = (groupId: number, optionId: number): number | null => {
    if (groupId !== singleVariantGroupId) return null
    const variant = variants.find(
      (candidate) => candidate.optionIds.length === 1 && candidate.optionIds[0] === optionId,
    )
    return variant ? variantRemaining(variant) : null
  }

  const handleConfirm = () => {
    if (!matchedVariant) return
    onConfirm({
      menuId: menu.id,
      variantId: matchedVariant.id,
      unitPrice: matchedVariant.price,
      variantLabel: matchedVariant.label,
      displayLabel: matchedVariant.label,
      preferences: preferences.length > 0 ? preferences : undefined,
    })
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.id}>
          <p className="text-label text-neutral-700 mb-2">{group.name}</p>
          <OptionGrid
            options={[...group.options]
              .sort((optionA, optionB) => optionA.displayOrder - optionB.displayOrder)
              .map((option) => {
                const remaining = optionRemaining(group.id, option.id)
                return {
                  key: String(option.id),
                  label: option.label,
                  stock: remaining,
                  disabled: remaining !== null && remaining <= 0,
                }
              })}
            selectedKey={
              selection[group.id] !== undefined ? String(selection[group.id]) : null
            }
            onSelect={(key) => handleSelect(group.id, Number(key))}
          />
        </div>
      ))}

      {/* Harga varian yang cocok, tampil langsung */}
      <div className="flex items-baseline justify-between border-t border-neutral-200 pt-3">
        <span className="text-body-sm text-neutral-600">Harga</span>
        <span className="text-title font-semibold text-neutral-900 tabular-nums">
          {matchedVariant ? formatCurrency(matchedVariant.price) : '-'}
        </span>
      </div>
      {/* Semua grup terpilih tapi tak ada varian aktif yang cocok. */}
      {!matchedVariant && allGroupsChosen && (
        <p className="text-caption text-warning-700">Kombinasi ini tidak tersedia</p>
      )}
      {matchedSoldOut && (
        <p className="text-caption text-warning-700">Stok {matchedVariant?.label} habis</p>
      )}

      <Button
        variant="primary"
        size="md"
        fullWidth
        disabled={!canConfirm}
        onClick={handleConfirm}
        className={cn("text-white")}
      >
        {confirmLabel ?? 'Tambah ke Pesanan'}
      </Button>
    </div>
  )
}

// ============================================================
// PaketPicker - untuk menu jenis "paket".
// ============================================================

function PaketPicker({
  menu,
  onConfirm,
  initialItem,
  confirmLabel,
}: {
  menu: Menu
  onConfirm: (result: VariantPickResult) => void
  initialItem?: TransactionItem
  confirmLabel?: string
}) {
  const components = useMemo(
    () => [...(menu.paketComponents ?? [])].sort((componentA, componentB) => componentA.displayOrder - componentB.displayOrder),
    [menu.paketComponents],
  )
  const fixedComponents = components.filter((component) => component.kind === 'fixed')
  const choiceComponents = components.filter((component) => component.kind === 'choice')

  const stock = useStock()

  // Isi pilihan awal dari item yang sedang diedit: untuk tiap slot, cocokkan pilihan
  // tersimpan (label slot + label opsi) -> set opsi terpilih; kalau opsinya varian,
  // isi juga varian terpilihnya.
  const initialPaketState = useMemo(() => {
    const selectionByComponentId: Record<number, number> = {}
    const subVariantByComponentId: Record<number, { variantId: number; variantLabel: string }> = {}
    for (const savedSelection of initialItem?.selections ?? []) {
      if (savedSelection.isPreference) {
        continue
      }
      const component = choiceComponents.find((candidate) => candidate.label === savedSelection.groupOrSlotLabel)
      if (!component) {
        continue
      }
      const option =
        component.choiceOptions.find((candidate) => candidate.label === savedSelection.chosenLabel) ??
        component.choiceOptions.find((candidate) =>
          savedSelection.targetVariantId != null
            ? candidate.targetVariantId === savedSelection.targetVariantId
            : candidate.targetMenuId === savedSelection.targetMenuId,
        )
      if (!option) {
        continue
      }
      selectionByComponentId[component.id] = option.id
      if (savedSelection.targetVariantId != null) {
        subVariantByComponentId[component.id] = {
          variantId: savedSelection.targetVariantId,
          variantLabel: savedSelection.chosenLabel,
        }
      }
    }
    return {
      selection: selectionByComponentId,
      subPicks: subVariantByComponentId,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // pilihan per slot: { id komponen -> id opsi }
  const [selection, setSelection] = useState<Record<number, number>>(initialPaketState.selection)
  // varian terpilih per slot (kalau opsinya menu varian): { id komponen -> {variantId, variantLabel} }
  const [subPicks, setSubPicks] = useState<
    Record<number, { variantId: number; variantLabel: string; stockSkuMenuId?: number | null }>
  >(initialPaketState.subPicks)
  // slot yang sedang membuka jendela varian kecil (nested).
  const [nestedTarget, setNestedTarget] = useState<{
    componentId: number
    targetMenuId: number
  } | null>(null)

  const handleSelectOption = (
    componentId: number,
    optionId: number,
    targetMenuId: number | null,
    targetVariantId: number | null,
  ) => {
    setSelection((previousSelection) => ({ ...previousSelection, [componentId]: optionId }))
    // Reset varian lama untuk slot ini saat ganti opsi.
    setSubPicks((previousSubPicks) => {
      const nextSubPicks = { ...previousSubPicks }
      delete nextSubPicks[componentId]
      return nextSubPicks
    })
    // Buka jendela varian kecil HANYA kalau opsi mengarah ke menu yang variannya belum
    // dipastikan. Loader-nya mengecek dulu: kalau menu itu memang varian -> minta pilih;
    // kalau bukan -> langsung tutup tanpa UI. Kalau variannya sudah ditentukan -> lewati.
    if (targetMenuId != null && targetVariantId == null) {
      setNestedTarget({ componentId, targetMenuId })
    }
  }

  const handleNestedConfirm = (componentId: number, result: VariantPickResult) => {
    if (result.variantId != null && result.variantLabel) {
      setSubPicks((previousSubPicks) => ({
        ...previousSubPicks,
        [componentId]: {
          variantId: result.variantId!,
          variantLabel: result.variantLabel!,
          // SKU stok varian hasil pilihan (untuk menjaga cap stok baris keranjang).
          // null kalau variannya stok tak dilacak.
          stockSkuMenuId: result.stockUsage?.[0]?.menuId ?? null,
        },
      }))
    }
    setNestedTarget(null)
  }

  // Semua choice slot harus terpilih.
  const allChoicesChosen = choiceComponents.every(
    (component) => component.choiceOptions.length === 0 || selection[component.id] !== undefined,
  )

  const handleConfirm = () => {
    const paketChoices: Record<
      string,
      { targetMenuId: number; variantId?: number | null; chosenLabel: string }
    > = {}
    // SKU stok per slot untuk pilihan yang mengarah ke varian (dipakai menghitung
    // pemakaian stok supaya cap baris keranjang akurat).
    const choiceVariantSkuByLabel: Record<string, number> = {}
    // Tambahan harga (upcharge) opsi terpilih masuk ke harga paket. Server menghitung
    // ulang angka yang sama; ini cuma biar tampilan keranjang/pembayaran cocok.
    let upcharge = 0
    for (const component of choiceComponents) {
      const optionId = selection[component.id]
      const option = component.choiceOptions.find((candidate) => candidate.id === optionId)
      if (!option || option.targetMenuId == null) {
        continue
      }
      if (option.upcharge) {
        upcharge += option.upcharge
      }
      const subPick = subPicks[component.id]
      paketChoices[component.label] = {
        targetMenuId: option.targetMenuId,
        variantId: subPick?.variantId ?? option.targetVariantId ?? null,
        chosenLabel: option.label,
      }
      if (subPick?.stockSkuMenuId != null) {
        choiceVariantSkuByLabel[component.label] = subPick.stockSkuMenuId
      }
    }
    const hasChoices = Object.keys(paketChoices).length > 0
    onConfirm({
      menuId: menu.id,
      unitPrice: menu.price + upcharge,
      displayLabel: menu.name,
      paketChoices: hasChoices ? paketChoices : undefined,
      // Hitung pemakaian stok DI SINI (paket tahu SKU variannya) supaya cap baris
      // keranjang akurat.
      stockUsage: resolveStockUsage(
        menu,
        null,
        hasChoices ? paketChoices : undefined,
        Object.keys(choiceVariantSkuByLabel).length > 0 ? choiceVariantSkuByLabel : undefined,
      ),
    })
  }

  return (
    <div className="space-y-4">
      {/* Komponen tetap (tidak bisa diubah) */}
      {fixedComponents.length > 0 && (
        <div>
          <p className="text-label text-neutral-700 mb-2">Item Termasuk</p>
          <ul className="flex flex-col gap-1">
            {fixedComponents.map((component) => (
              <li
                key={component.id}
                className="flex items-center gap-2 text-body-sm text-neutral-800"
              >
                <Check className="h-4 w-4 text-success-600 shrink-0" aria-hidden />
                <span>
                  {component.label}
                  {component.qty > 1 && (
                    <span className="text-neutral-500 tabular-nums"> ×{component.qty}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Slot pilihan */}
      {choiceComponents.map((component) => {
        const chosenOptionId = selection[component.id]
        const subPick = subPicks[component.id]
        return (
          <div key={component.id}>
            <p className="text-label text-neutral-700 mb-2">
              {component.label}
              {component.qty > 1 && (
                <span className="text-neutral-500 tabular-nums"> (×{component.qty})</span>
              )}
            </p>
            <OptionGrid
              options={component.choiceOptions.map((option) => {
                // Opsi yang mengarah ke SKU porsi langsung: tampilkan sisa + matikan kalau
                // habis. Opsi yang mengarah ke menu varian: sisa stoknya muncul nanti saat
                // memilih variannya (di jendela varian kecil).
                let remaining: number | null = null
                if (option.targetMenuId != null) {
                  remaining = stock.remainingForMenu(option.targetMenuId)
                }
                return {
                  key: String(option.id),
                  label: option.label,
                  sub: option.upcharge > 0 ? `+${formatCurrency(option.upcharge)}` : undefined,
                  stock: remaining,
                  disabled: remaining !== null && remaining <= 0,
                }
              })}
              selectedKey={chosenOptionId !== undefined ? String(chosenOptionId) : null}
              onSelect={(key) => {
                const option = component.choiceOptions.find((candidate) => candidate.id === Number(key))
                handleSelectOption(
                  component.id,
                  Number(key),
                  option?.targetMenuId ?? null,
                  option?.targetVariantId ?? null,
                )
              }}
            />
            {subPick && (
              <p className="text-caption text-primary-700 mt-1.5">
                Varian: {subPick.variantLabel}
              </p>
            )}
          </div>
        )
      })}

      <Button
        variant="primary"
        size="md"
        fullWidth
        disabled={!allChoicesChosen}
        onClick={handleConfirm}
        className={cn("text-white")}
      >
        {confirmLabel ?? 'Tambah ke Pesanan'}
      </Button>

      {/* Jendela varian kecil untuk slot yang opsinya menu varian. */}
      {nestedTarget && (
        <NestedVariantLoader
          targetMenuId={nestedTarget.targetMenuId}
          onConfirm={(result) => handleNestedConfirm(nestedTarget.componentId, result)}
          onClose={() => setNestedTarget(null)}
        />
      )}
    </div>
  )
}

// ============================================================
// NestedVariantLoader - ambil detail menu target; kalau jenis varian buka jendela
// varian kecil, kalau bukan langsung tutup tanpa UI.
// ============================================================

function NestedVariantLoader({
  targetMenuId,
  onConfirm,
  onClose,
}: {
  targetMenuId: number
  onConfirm: (result: VariantPickResult) => void
  onClose: () => void
}) {
  const { menu: targetMenu, isLoading } = useMenuDetail(targetMenuId)

  // Target bukan menu varian -> tak perlu pilih sub-varian (pilihan slot sudah tercatat).
  // Tutup loader lewat useEffect, BUKAN saat render - memanggil tutup di tengah render
  // memicu peringatan React "Cannot update a component while rendering a different one".
  const isNonVariant = !!targetMenu && targetMenu.kind !== 'variant'
  useEffect(() => {
    if (isNonVariant) onClose()
  }, [isNonVariant, onClose])

  // Selama mengambil data atau saat target bukan varian: tidak menggambar apa pun.
  // Jendela paket induk tetap terbuka di belakang (tak ada kedipan dialog "Memuat…").
  if (isLoading || !targetMenu || isNonVariant) {
    return null
  }

  return <VariantPickerModal menu={targetMenu} onConfirm={onConfirm} onClose={onClose} />
}
