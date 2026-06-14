// REV 2.10 VariantPickerModal - generic POS picker driven by menu.kind.
// Menggantikan SubOptionsModal (paket berbasis nama → data-driven catalog layer).
//
// 3 mode by menu.kind:
//   - 'variant': 1 group block per optionGroup (ordered displayOrder), pilih 1 opsi
//     per group. Grup affectsVariant=true menentukan MenuVariant (match by optionId set
//     EXACT). Grup affectsVariant=false = free-preference (mis. Suhu) - tidak pengaruh
//     varian, dikumpulkan jadi preferences[]. Confirm disabled sampai semua grup terisi
//     dan ada varian yang match. Harga live = varian yang match.
//   - 'paket': komponen fixed read-only (label + qty); tiap komponen choice = group block
//     dari choiceOptions (pilih 1). Kalau targetMenu opsi adalah kind=variant, buka
//     VariantPickerModal NESTED untuk capture sub-varian. Bentuk paketChoices
//     { [slotLabel]: { targetMenuId, variantId?, chosenLabel } }. unitPrice = paket base.
//   - 'simple': biasanya tidak dibuka (MenuGrid addItem langsung). Kalau dibuka, confirm
//     dengan { menuId, unitPrice: menu.price, displayLabel: menu.name }.
//
// Kalau menu tidak punya nested catalog (optionGroups/variants/paketComponents
// undefined), fetch menuService.detail(menu.id) via React Query + loading state.
//
// Tone/typography mengikuti SubOptionsModal lama + PaymentModal: Dialog primitive,
// button grid min-h-[44px], text-label group header, footer Button primary fullWidth.

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import type { Menu, MenuVariant, TransactionItem } from '@/types'
import { menuService } from '@/services/menuService'
import { resolveStockUsage } from '@/lib/stock'
import { useStock } from '@/hooks/useStock'
import { formatCurrency, cn } from '@/lib/utils'
import { Dialog, Button, Skeleton } from '@/design-system/primitives'

/** REV 2.10: hasil VariantPickerModal yang dikirim ke parent (POSPage → addItem). */
export interface VariantPickResult {
  menuId: number
  /** Harga per unit untuk cart line (varian = varian.price; paket = base; simple = menu.price). */
  unitPrice: number
  /** Label display di cart row. */
  displayLabel: string
  /** Set untuk menu varian. */
  variantId?: number | null
  variantLabel?: string | null
  /** Set untuk menu paket - 1 entry per slot choice. */
  paketChoices?: Record<
    string,
    { targetMenuId: number; variantId?: number | null; chosenLabel: string }
  >
  /** Free-preference (grup affectsVariant=false). */
  preferences?: { groupLabel: string; chosenLabel: string }[]
  /** REV no-negative-stock: konsumsi stok per unit (resolveStockUsage). */
  stockUsage?: { menuId: number; qty: number }[]
}

interface Props {
  menu: Menu
  onConfirm: (result: VariantPickResult) => void
  onClose: () => void
  /** REV 2.14: item tersimpan yang sedang diedit → seed pilihan awal (pre-fill). */
  initialItem?: TransactionItem
  /** REV 2.14: label tombol confirm. Default "Tambah ke Pesanan"; edit pakai "Simpan Perubahan". */
  confirmLabel?: string
}

/** Cek apakah catalog layer sudah ter-include di menu (list pakai menuDetailInclude). */
function hasCatalog(menu: Menu): boolean {
  return (
    menu.optionGroups !== undefined &&
    menu.variants !== undefined &&
    menu.paketComponents !== undefined
  )
}

export default function VariantPickerModal({ menu, onConfirm, onClose, initialItem, confirmLabel }: Props) {
  // Kalau menu list belum bawa nested catalog, fetch detail. Umumnya sudah ada
  // (backend list pakai menuDetailInclude) → query disabled, langsung pakai menu prop.
  const needsFetch = !hasCatalog(menu)
  const { data: fetched, isLoading } = useQuery({
    queryKey: ['menu', 'detail', menu.id],
    queryFn: () => menuService.detail(menu.id),
    enabled: needsFetch,
  })

  const resolved = needsFetch ? fetched : menu

  // REV no-negative-stock: semua jalur confirm lewat sini supaya stockUsage
  // selalu terisi (resolveStockUsage dari resolved menu detail).
  const handleConfirm = (result: VariantPickResult) =>
    onConfirm({
      ...result,
      // PaketPicker sudah menghitung stockUsage (punya SKU hop varian) -> pakai apa adanya.
      // Jalur varian/simple tidak set stockUsage -> hitung di sini dari resolved menu.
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
// PickerBody - render setelah catalog tersedia (resolved menu).
// Footer button + content keduanya di dalam Dialog children supaya state
// (selection) bisa drive enable/disable confirm. Footer Dialog tidak dipakai
// karena butuh akses ke selection state - pakai sticky button di akhir body.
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
  // simple - jarang dibuka. Confirm langsung.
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
            onConfirm({ menuId: menu.id, unitPrice: menu.price, displayLabel: menu.name })
          }
        >
          {confirmLabel ?? 'Tambah ke Pesanan'}
        </Button>
      </div>
    </div>
  )
}

// ============================================================
// Option VariantPicker - untuk menu. Pilih opsi per grup, match ke varian.
// ============================================================

function OptionGrid({
  options,
  selectedKey,
  onSelect,
}: {
  // stock = sisa stok SKU pilihan (null = tak di-track / tak dibatasi).
  // disabled = pilihan tidak bisa dipilih (mis. stok habis).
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
// VariantPicker - menu kind=variant.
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
  // REV 2.10 P7: varian nonaktif (isActive=false) tidak boleh ikut matching/selection.
  const variants = useMemo(
    () => (menu.variants ?? []).filter((variant) => variant.isActive !== false),
    [menu.variants],
  )

  const stock = useStock()
  // Sisa stok 1 varian (lewat stockTargetMenuId-nya), SUDAH dikurangi isi cart.
  // null = tak dibatasi (nonStock / tak ada).
  const variantRemaining = (variant: MenuVariant): number | null => {
    if (variant.stockTargetMenuId == null) {
      return null
    }
    return stock.remainingForMenu(variant.stockTargetMenuId)
  }

  // REV 2.14: pre-fill dari item tersimpan. Grup affectsVariant diisi dari
  // variant.optionIds; grup free-preference dari selections isPreference=true
  // (cocokkan nama grup + label opsi). Dihitung sekali (mount).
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

  // Resolve matched variant: set chosen optionId dari grup affectsVariant=true
  // harus EXACT EQUAL dengan variant.optionIds set.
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

  // Preferences dari grup affectsVariant=false.
  const preferences = useMemo(() => {
    return groups
      .filter((group) => !group.affectsVariant)
      .map((group) => {
        const optionId = selection[group.id]
        const option = group.options.find((candidate) => candidate.id === optionId)
        return option ? { groupLabel: group.name, chosenLabel: option.label } : null
      })
      .filter((preference): preference is { groupLabel: string; chosenLabel: string } => preference !== null)
  }, [groups, selection])

  // Semua grup (variant + preference) harus terisi (kalau punya opsi).
  const allGroupsChosen = groups.every(
    (group) => group.options.length === 0 || selection[group.id] !== undefined,
  )
  // Gate stok: varian hasil match tidak boleh sold out (sisa <= 0). Ini juga menangkap
  // varian multi-grup yang tak bisa di-cap per-opsi di bawah.
  const matchedRemaining = matchedVariant ? variantRemaining(matchedVariant) : null
  const matchedSoldOut = matchedRemaining !== null && matchedRemaining <= 0
  const canConfirm = allGroupsChosen && matchedVariant !== null && !matchedSoldOut

  // Per-opsi sisa stok HANYA untuk grup-varian tunggal (1 opsi = 1 varian). Kombinasi
  // multi-grup tak bisa dipetakan per-opsi -> diserahkan ke gate tombol di atas.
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

      {/* Harga live varian yang match */}
      <div className="flex items-baseline justify-between border-t border-neutral-200 pt-3">
        <span className="text-body-sm text-neutral-600">Harga</span>
        <span className="text-title font-semibold text-neutral-900 tabular-nums">
          {matchedVariant ? formatCurrency(matchedVariant.price) : '-'}
        </span>
      </div>
      {/* REV 2.10 P7: semua grup terpilih tapi tidak ada varian AKTIF yang match. */}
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
      >
        {confirmLabel ?? 'Tambah ke Pesanan'}
      </Button>
    </div>
  )
}

// ============================================================
// PaketPicker - menu kind=paket.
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

  // REV 2.14: pre-fill dari item tersimpan. Untuk tiap slot choice, cocokkan
  // selection tersimpan (label slot + label opsi) → set opsi terpilih; seed
  // subPicks dari targetVariantId bila ada (caption varian best-effort = chosenLabel).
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
    return { selection: selectionByComponentId, subPicks: subVariantByComponentId }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // selection per choice slot: { componentId -> optionId }
  const [selection, setSelection] = useState<Record<number, number>>(initialPaketState.selection)
  // sub-variant pick per slot (kalau opsi target adalah menu varian): { componentId -> {variantId, variantLabel} }
  const [subPicks, setSubPicks] = useState<
    Record<number, { variantId: number; variantLabel: string; stockSkuMenuId?: number | null }>
  >(initialPaketState.subPicks)
  // nested picker target: menu varian + komponen yang sedang dipilih sub-variannya.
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
    // Reset sub-pick lama untuk slot ini saat ganti opsi.
    setSubPicks((previousSubPicks) => {
      const nextSubPicks = { ...previousSubPicks }
      delete nextSubPicks[componentId]
      return nextSubPicks
    })
    // Buka nested sub-picker HANYA kalau opsi mengarah ke sebuah menu tanpa varian
    // spesifik yang sudah dipin. NestedVariantLoader fetch detail untuk cek apakah
    // kind=variant (perlu pilih varian) atau bukan (langsung tutup, tanpa UI).
    // Kalau targetVariantId sudah diset, varian sudah terpilih → tak perlu sub-pick.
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
          // SKU stok varian hasil hop (resolveStockUsage menu varian = [{stockTargetMenuId, 1}]).
          // null kalau varian nonStock (tidak membatasi cap).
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
    // SKU stok per slot untuk pilihan yang menarget varian (hop varian -> stockTargetMenuId,
    // diresolusi saat sub-pick). Dioper ke resolveStockUsage supaya cap cart row akurat.
    const choiceVariantSkuByLabel: Record<string, number> = {}
    // REV: tambahan harga (upcharge) opsi terpilih masuk ke harga paket. Backend
    // recompute angka yang sama dari graph (resolvePaketUpcharge) - ini biar tampilan
    // cart/pembayaran cocok dengan yang ditagih.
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
      // Hitung stockUsage DI SINI (PaketPicker punya SKU hop varian) supaya cap cart row
      // akurat. VariantPickerModal.handleConfirm memakai stockUsage ini apa adanya bila ada.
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
      {/* Komponen fixed (read-only) */}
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

      {/* Komponen choice (slot pilihan) */}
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
                // Opsi SKU porsi langsung (mis. "Paha Goreng" -> #5): tampilkan sisa + disable
                // kalau habis. Opsi yang menarget menu varian (nonStock) -> remaining null ->
                // tanpa badge; sisa stoknya muncul saat sub-pick (picker varian nested).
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
      >
        {confirmLabel ?? 'Tambah ke Pesanan'}
      </Button>

      {/* Nested variant picker untuk slot yang target-nya menu varian. */}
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
// NestedVariantLoader - fetch target menu detail; kalau kind=variant buka
// VariantPickerModal nested, kalau bukan langsung confirm tanpa varian (close).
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
  const { data: targetMenu, isLoading } = useQuery({
    queryKey: ['menu', 'detail', targetMenuId],
    queryFn: () => menuService.detail(targetMenuId),
  })

  // Target bukan menu varian → tidak perlu sub-pick (selection sudah tercatat di
  // paket level lewat opsi yang dipilih). Tutup loader lewat useEffect, BUKAN saat
  // render - memanggil onClose (setNestedTarget) di tengah render parent PaketPicker
  // memicu warning React "Cannot update a component while rendering a different one".
  const isNonVariant = !!targetMenu && targetMenu.kind !== 'variant'
  useEffect(() => {
    if (isNonVariant) onClose()
  }, [isNonVariant, onClose])

  // Selama fetch atau saat target non-varian: tidak render apa pun. Paket modal
  // induk tetap terbuka di belakang, jadi tak ada flash dialog "Memuat varian…".
  if (isLoading || !targetMenu || isNonVariant) {
    return null
  }

  return <VariantPickerModal menu={targetMenu} onConfirm={onConfirm} onClose={onClose} />
}
