/**
 * MenuTargetCombobox - thin wrapper Combobox untuk memilih menu stock target.
 *
 * 2 cara pakai:
 * - **Default**: tanpa prop `options`. Komponen mengambil sendiri daftar menu
 *   ber-stok porsi, dan nilainya = NAMA menu.
 * - **Dikendalikan**: induk mengirim `options` sendiri (nilainya = id menu). Komponen
 *   tinggal menampilkan pilihan yang diberi, tidak mengambil sendiri.
 */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Combobox, type ComboboxOption } from '@/design-system/primitives/Combobox'
import { menuService } from '@/services/menuService'

interface MenuTargetComboboxProps {
  value: string
  onChange: (value: string) => void
  label?: string
  hideLabel?: boolean
  placeholder?: string
  helper?: string
  error?: string
  /** Nama menu yang harus di-exclude dari pilihan (mis. menu yang sedang di-edit).
   * Hanya berlaku di mode default (self-fetch). */
  excludeNames?: string[]
  containerClassName?: string
  /** Kalau diisi, komponen memakai pilihan ini apa adanya (tidak mengambil sendiri).
   * Nilai yang disimpan mengikuti option.value (mis. id menu). */
  options?: ComboboxOption[]
}

export function MenuTargetCombobox({
  value,
  onChange,
  label = 'Menu Stok Target',
  hideLabel,
  placeholder = 'Pilih menu...',
  helper,
  error,
  excludeNames = [],
  containerClassName,
  options: optionsProp,
}: MenuTargetComboboxProps) {
  const controlled = optionsProp !== undefined

  const { data: menus = [], isLoading } = useQuery({
    queryKey: ['menus', 'portion-targets'],
    queryFn: () => menuService.list({ activeOnly: true }),
    staleTime: 30_000,
    enabled: !controlled,
  })

  const selfOptions = useMemo(() => {
    const excludeSet = new Set(excludeNames)
    return menus
      .filter((menu) => menu.stockType === 'portion' && !excludeSet.has(menu.name))
      .map((menu) => ({
        value: menu.name,
        label: menu.name,
        helper: menu.category,
      }))
  }, [menus, excludeNames])

  const options = controlled ? optionsProp! : selfOptions

  return (
    <Combobox
      label={label}
      hideLabel={hideLabel}
      placeholder={!controlled && isLoading ? 'Memuat...' : placeholder}
      searchPlaceholder="Cari nama menu..."
      emptyText="Belum ada SKU"
      options={options}
      value={value}
      onValueChange={onChange}
      helper={helper}
      error={error}
      containerClassName={containerClassName}
    />
  )
}
