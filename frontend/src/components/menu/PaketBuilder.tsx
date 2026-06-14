/**
 * PaketBuilder REV 2.10 - form visual untuk menu kind=paket dengan komponen
 * berbasis FK (targetMenuId), menggantikan shape name-JSON legacy.
 *
 * Emit/consume `PaketComponentUpsertPayload[]`:
 * - **Item Tetap (kind='fixed')**: menu yang selalu masuk paket + qty.
 *   targetMenuId = menu yang stoknya di-decrement (portion/linked); nonStock
 *   target = info-only.
 * - **Slot Pilihan (kind='choice')**: customer pilih 1 opsi. choiceOptions =
 *   list { label, targetMenuId, upcharge }. targetVariantId dibiarkan null
 *   untuk sekarang.
 */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { Input } from '@/design-system/primitives/Input'
import { Button } from '@/design-system/primitives/Button'
import { Combobox, type ComboboxOption } from '@/design-system/primitives/Combobox'
import { menuService } from '@/services/menuService'
import type { Menu } from '@/types'
import type {
  PaketComponentUpsertPayload,
  PaketChoiceOptionUpsertPayload,
} from '@/types'

// ============================================================
// Working state (round-trips ke PaketComponentUpsertPayload[])
// ============================================================

export interface PaketFixedState {
  targetMenuId: number | null
  qty: number
}

export interface PaketChoiceOptionState {
  label: string
  targetMenuId: number | null
  /** REV: kalau opsi ini di-pin ke 1 varian spesifik (mis. "Teh Manis Jumbo"),
   * isi varian-nya. null = opsi simple / menu varian yang bercabang saat order. */
  targetVariantId: number | null
  upcharge: number
}

export interface PaketChoiceState {
  label: string
  options: PaketChoiceOptionState[]
}

export interface PaketBuilderValue {
  fixedItems: PaketFixedState[]
  choices: PaketChoiceState[]
}

interface PaketBuilderProps {
  value: PaketBuilderValue
  onChange: (next: PaketBuilderValue) => void
  /** Nama menu yang sedang di-edit (di-exclude dari pilihan target). */
  excludeMenuName?: string
}

// ============================================================
// Helpers (round-trip)
// ============================================================

export const emptyPaketBuilderValue: PaketBuilderValue = {
  fixedItems: [],
  choices: [],
}

/**
 * Bangun payload FK final (fixed dulu, lalu choices) dengan displayOrder.
 *
 * Backend `paketComponentSchema.label` wajib non-empty untuk SEMUA komponen,
 * termasuk fixed. Fixed item label di-derive dari nama menu target via
 * `menuNameById` (fallback "Item" kalau tak ketemu).
 */
export function buildPaketComponentsPayload(
  state: PaketBuilderValue,
  menuNameById: Map<number, string> = new Map(),
): PaketComponentUpsertPayload[] {
  const components: PaketComponentUpsertPayload[] = []
  let order = 0

  for (const fixedItem of state.fixedItems) {
    if (fixedItem.targetMenuId === null) {
      continue
    }
    // Backend wajib label non-empty utk fixed juga. Derive dari nama menu target,
    // trim, dan fallback "Item" kalau kosong/whitespace/tak ketemu.
    const derivedName = (menuNameById.get(fixedItem.targetMenuId) ?? '').trim()
    components.push({
      kind: 'fixed',
      label: derivedName || 'Item',
      qty: fixedItem.qty > 0 ? fixedItem.qty : 1,
      displayOrder: order++,
      targetMenuId: fixedItem.targetMenuId,
      targetVariantId: null,
      choiceOptions: [],
    })
  }

  for (const choice of state.choices) {
    const choiceOptions: PaketChoiceOptionUpsertPayload[] = choice.options
      .filter((option) => option.label.trim())
      .map((option) => ({
        label: option.label.trim(),
        targetMenuId: option.targetMenuId,
        targetVariantId: option.targetVariantId,
        upcharge: option.upcharge > 0 ? option.upcharge : 0,
      }))
    components.push({
      kind: 'choice',
      label: choice.label.trim(),
      qty: 1,
      displayOrder: order++,
      targetMenuId: null,
      targetVariantId: null,
      choiceOptions,
    })
  }

  return components
}

/** Konversi Menu detail (paketComponents) -> editor state (edit mode). */
export function menuToPaketBuilderState(menu: Menu): PaketBuilderValue {
  const components = (menu.paketComponents ?? [])
    .slice()
    .sort((componentA, componentB) => componentA.displayOrder - componentB.displayOrder)

  const fixedItems: PaketFixedState[] = components
    .filter((component) => component.kind === 'fixed')
    .map((component) => ({ targetMenuId: component.targetMenuId, qty: component.qty > 0 ? component.qty : 1 }))

  const choices: PaketChoiceState[] = components
    .filter((component) => component.kind === 'choice')
    .map((component) => ({
      label: component.label,
      options: component.choiceOptions.map((option) => ({
        label: option.label,
        targetMenuId: option.targetMenuId,
        targetVariantId: option.targetVariantId,
        upcharge: option.upcharge,
      })),
    }))

  return { fixedItems, choices }
}

// ============================================================
// Section: Fixed items
// ============================================================

function FixedItemsSection({
  items,
  onChange,
  menuOptions,
}: {
  items: PaketFixedState[]
  onChange: (next: PaketFixedState[]) => void
  menuOptions: ComboboxOption[]
}) {
  const updateAt = (index: number, patch: Partial<PaketFixedState>) => {
    onChange(items.map((item, position) => (position === index ? { ...item, ...patch } : item)))
  }

  const addItem = () => {
    onChange([...items, { targetMenuId: null, qty: 1 }])
  }

  const removeAt = (index: number) => {
    onChange(items.filter((_, position) => position !== index))
  }

  return (
    <section className="flex flex-col gap-2.5">
      <div>
        <h4 className="text-body-sm font-semibold text-neutral-900">
          Yang Selalu Masuk
        </h4>
        <p className="text-caption text-neutral-500">
          Stok otomatis terhitung tiap paket terjual.
        </p>
      </div>

      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={index}
              className="flex items-end gap-2 rounded-md border border-neutral-200 bg-white p-2.5"
            >
              <Combobox
                label="Menu"
                value={item.targetMenuId !== null ? String(item.targetMenuId) : ''}
                onValueChange={(value) =>
                  updateAt(index, { targetMenuId: value ? Number(value) : null })
                }
                options={menuOptions}
                placeholder="Pilih menu..."
                searchPlaceholder="Cari menu..."
                emptyText="Tidak ada menu"
                containerClassName="flex-1 min-w-0"
              />
              <Input
                label="Qty"
                type="number"
                inputMode="numeric"
                value={item.qty || ''}
                onChange={(event) => updateAt(index, { qty: Number(event.target.value) || 0 })}
                min={1}
                placeholder="1"
                containerClassName="w-20 shrink-0"
              />
              <button
                type="button"
                onClick={() => removeAt(index)}
                className="rounded-md p-2.5 text-danger-600 hover:bg-danger-50 shrink-0"
                aria-label={`Hapus item tetap ${index + 1}`}
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={addItem}
        leftIcon={<Plus className="h-4 w-4" aria-hidden />}
        className="self-start"
      >
        Tambah item tetap
      </Button>
    </section>
  )
}

// ============================================================
// Section: Choice slot editor
// ============================================================

function ChoiceSlotEditor({
  choice,
  onChange,
  onRemove,
  menuOptions,
  variantMenus,
  slotIndex,
}: {
  choice: PaketChoiceState
  onChange: (next: PaketChoiceState) => void
  onRemove: () => void
  menuOptions: ComboboxOption[]
  variantMenus: { id: number; name: string; variants: { id: number; label: string }[] }[]
  slotIndex: number
}) {
  const updateOption = (index: number, patch: Partial<PaketChoiceOptionState>) => {
    const next = choice.options.map((option, position) => (position === index ? { ...option, ...patch } : option))
    onChange({ ...choice, options: next })
  }

  const addOption = () => {
    onChange({
      ...choice,
      options: [
        ...choice.options,
        { label: '', targetMenuId: null, targetVariantId: null, upcharge: 0 },
      ],
    })
  }

  const removeOption = (index: number) => {
    onChange({
      ...choice,
      options: choice.options.filter((_, position) => position !== index),
    })
  }

  // Info varian (untuk render opsi yang di-pin ke 1 varian) + picker "muat varian".
  const variantById = useMemo(() => {
    const map = new Map<number, { menuName: string; variantLabel: string }>()
    for (const variantMenu of variantMenus) {
      for (const variant of variantMenu.variants) {
        map.set(variant.id, { menuName: variantMenu.name, variantLabel: variant.label })
      }
    }
    return map
  }, [variantMenus])
  const variantMenuOptions: ComboboxOption[] = variantMenus.map((variantMenu) => ({
    value: String(variantMenu.id),
    label: variantMenu.name,
    helper: `${variantMenu.variants.length} varian`,
  }))

  // "Muat varian dari menu": tambah 1 opsi per varian (di-pin via targetVariantId),
  // skip varian yang sudah ada di slot. Owner tinggal isi tambahan harga tiap varian.
  const loadVariantsFrom = (menuId: number) => {
    const variantMenu = variantMenus.find((candidate) => candidate.id === menuId)
    if (!variantMenu) {
      return
    }
    const existing = new Set(
      choice.options.map((option) => option.targetVariantId).filter((value): value is number => value != null),
    )
    const newOptions: PaketChoiceOptionState[] = variantMenu.variants
      .filter((variant) => !existing.has(variant.id))
      .map((variant) => ({ label: variant.label, targetMenuId: variantMenu.id, targetVariantId: variant.id, upcharge: 0 }))
    if (newOptions.length > 0) {
      onChange({ ...choice, options: [...choice.options, ...newOptions] })
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-neutral-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <Input
          label={`Pilihan ${slotIndex + 1}`}
          hideLabel
          value={choice.label}
          onChange={(event) => onChange({ ...choice, label: event.target.value })}
          placeholder="Nama pilihan (mis. Pilih Minuman)"
          containerClassName="flex-1"
        />
        <button
          type="button"
          onClick={onRemove}
          className="rounded-md p-2 text-danger-600 hover:bg-danger-50"
          aria-label={`Hapus pilihan ${slotIndex + 1}`}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {choice.options.length > 0 && (
        <ul className="flex flex-col gap-2">
          {choice.options.map((option, index) => (
            <li
              key={index}
              className="flex flex-col gap-2 rounded-md bg-neutral-50 p-2"
            >
              <div className="flex items-center gap-2">
                <Input
                  label="Tulisan untuk customer"
                  hideLabel
                  value={option.label}
                  onChange={(event) => updateOption(index, { label: event.target.value })}
                  placeholder="Tulisan customer (mis. Teh Manis)"
                  containerClassName="flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => removeOption(index)}
                  className="rounded-md p-2 text-danger-600 hover:bg-danger-50 shrink-0"
                  aria-label={`Hapus opsi ${index + 1}`}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {option.targetVariantId != null ? (
                  <div className="flex items-center min-w-0 text-caption text-neutral-600 rounded-md bg-white border border-neutral-200 px-2.5 py-2">
                    Varian: {variantById.get(option.targetVariantId)?.variantLabel ?? option.label}
                    {variantById.get(option.targetVariantId)?.menuName
                      ? ` · ${variantById.get(option.targetVariantId)!.menuName}`
                      : ''}
                  </div>
                ) : (
                  <Combobox
                    label="Kurangi stok"
                    hideLabel
                    value={option.targetMenuId !== null ? String(option.targetMenuId) : ''}
                    onValueChange={(value) =>
                      updateOption(index, { targetMenuId: value ? Number(value) : null })
                    }
                    options={menuOptions}
                    placeholder="Kurangi stok... (kosong = info aja)"
                    searchPlaceholder="Cari menu..."
                    emptyText="Belum ada SKU"
                    containerClassName="min-w-0"
                  />
                )}
                <Input
                  label="Tambahan harga"
                  hideLabel
                  type="number"
                  inputMode="numeric"
                  value={option.upcharge || ''}
                  onChange={(event) =>
                    updateOption(index, { upcharge: Number(event.target.value) || 0 })
                  }
                  min={0}
                  step={1000}
                  placeholder="Tambahan harga (0)"
                  containerClassName="min-w-0"
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={addOption}
          leftIcon={<Plus className="h-4 w-4" aria-hidden />}
        >
          Tambah opsi
        </Button>
        {variantMenuOptions.length > 0 && (
          <Combobox
            hideLabel
            label="Muat varian dari menu"
            value=""
            onValueChange={(value) => {
              if (value) {
                loadVariantsFrom(Number(value))
              }
            }}
            options={variantMenuOptions}
            placeholder="+ Muat varian dari menu…"
            searchPlaceholder="Cari menu varian..."
            emptyText="Tidak ada menu varian"
            containerClassName="min-w-[15rem]"
          />
        )}
      </div>
    </div>
  )
}

// ============================================================
// Main component
// ============================================================

export function PaketBuilder({ value, onChange, excludeMenuName }: PaketBuilderProps) {
  // Semua menu (incl. hidden SKU) sebagai pilihan target paket - owner perlu
  // bisa arahkan ke nonStock (Nasi Putih) maupun SKU stok granular.
  const { data: menus = [] } = useQuery({
    queryKey: ['menus', 'paket-targets'],
    queryFn: () => menuService.list({ activeOnly: false, includeHidden: true }),
    staleTime: 30_000,
  })

  const menuOptions = useMemo<ComboboxOption[]>(
    () =>
      menus
        .filter((menu) => menu.name !== excludeMenuName)
        .map((menu) => ({ value: String(menu.id), label: menu.name, helper: menu.category })),
    [menus, excludeMenuName],
  )

  // Menu varian (+ varian aktifnya) untuk fitur "Muat varian dari menu" di slot pilihan.
  const variantMenus = useMemo(
    () =>
      menus
        .filter((menu) => menu.kind === 'variant' && menu.name !== excludeMenuName)
        .map((menu) => ({
          id: menu.id,
          name: menu.name,
          variants: (menu.variants ?? [])
            .filter((variant) => variant.isActive !== false)
            .map((variant) => ({ id: variant.id, label: variant.label })),
        }))
        .filter((menu) => menu.variants.length > 0),
    [menus, excludeMenuName],
  )

  const updateChoice = (index: number, next: PaketChoiceState) => {
    onChange({
      ...value,
      choices: value.choices.map((choice, position) => (position === index ? next : choice)),
    })
  }

  const addChoice = () => {
    onChange({
      ...value,
      choices: [...value.choices, { label: '', options: [] }],
    })
  }

  const removeChoice = (index: number) => {
    onChange({
      ...value,
      choices: value.choices.filter((_, position) => position !== index),
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg bg-neutral-50 border border-neutral-200 p-4">
      <FixedItemsSection
        items={value.fixedItems}
        onChange={(next) => onChange({ ...value, fixedItems: next })}
        menuOptions={menuOptions}
      />

      <section className="flex flex-col gap-2.5">
        <div>
          <h4 className="text-body-sm font-semibold text-neutral-900">
            Pilihan Customer
          </h4>
          <p className="text-caption text-neutral-500">
            Customer pilih 1 opsi tiap pilihan saat order.
          </p>
        </div>

        {value.choices.map((choice, index) => (
          <ChoiceSlotEditor
            key={index}
            choice={choice}
            onChange={(next) => updateChoice(index, next)}
            onRemove={() => removeChoice(index)}
            menuOptions={menuOptions}
            variantMenus={variantMenus}
            slotIndex={index}
          />
        ))}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addChoice}
          leftIcon={<Plus className="h-4 w-4" aria-hidden />}
          className="self-start"
        >
          Tambah Pilihan
        </Button>
      </section>
    </div>
  )
}
