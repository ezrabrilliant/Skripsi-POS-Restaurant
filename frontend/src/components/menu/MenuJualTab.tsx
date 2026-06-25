// MenuJualTab.tsx - tab "Menu Jual" untuk Katalog Menu (REV UX elevation).
// Pohon expandable: baris menu jual (posVisible=true); kind variant/paket bisa
// di-expand → anak SKU (nama, stok, modal) resolved client-side via buildChildrenMap.
// Query + showInactive dimiliki host (MenuPage); tab ini menerima props.
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Plus, Pencil, Trash2, RotateCcw, History, ArrowRight, UtensilsCrossed } from 'lucide-react'
import { menuService } from '@/services/menuService'
import type { Menu, StockType } from '@/types'
import { formatCurrency, cn, computeMargin, formatLaba } from '@/lib/utils'
import {
  Button,
  IconButton,
  Combobox,
  Checkbox,
  Badge,
  DataTable,
  FilterToolbar,
  type DataTableColumn,
  type ComboboxOption,
} from '@/design-system/primitives'
import { useIsMobile } from '@/design-system/hooks/useMediaQuery'
import { useToast } from '@/design-system/hooks/useToast'
import { useConfirm } from '@/design-system/hooks/useConfirm'
import { useMutation } from '@tanstack/react-query'
import { MenuFormModal } from '@/components/MenuFormModal'
import { CostHistoryDrawer } from '@/components/menu/CostHistoryDrawer'
import { SortableHeader } from '@/components/stock/SortableHeader'
import { MenuTypeFilter, toggleStockType } from '@/components/stock/MenuTypeFilter'
import { buildChildrenMap, computeMenuCost, computeMenuLaba } from '@/components/menu/menuTree'

type MenuSortKey = 'name' | 'price' | 'category'
type SortDir = 'asc' | 'desc'

const MENU_SORT_OPTIONS: ComboboxOption[] = [
  { value: 'category', label: 'Kategori' },
  { value: 'name', label: 'Nama (A–Z)' },
  { value: 'price', label: 'Harga (murah dulu)' },
]

const STOCK_TYPE_LABEL: Record<StockType, string> = {
  portion: 'Stok porsi',
  linked: 'Ikut menu lain',
  nonStock: 'Tidak di-track',
}

/** Thumbnail foto menu 44px untuk sel Nama. Pola sama dengan MenuGrid POS:
 * object-cover + fallback ikon garpu saat menu belum berfoto. */
function MenuThumb({ menu }: { menu: Menu }) {
  return (
    <div className="h-11 w-11 shrink-0 rounded-lg overflow-hidden bg-neutral-100">
      {menu.imageUrl ? (
        // alt="" disengaja (dekoratif): nama menu sudah jadi teks di sel yang sama,
        // jadi screen reader tak perlu mengumumkannya dua kali. (Beda dari MenuGrid
        // yang pakai alt={name} karena di sana gambar = elemen utama kartu.)
        <img
          src={menu.imageUrl}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-neutral-300">
          <UtensilsCrossed className="h-5 w-5" />
        </div>
      )}
    </div>
  )
}

/** Induk varian/paket: harga & modal beragam per-jenis → laba dilihat per-SKU dan
 * modal ditampilkan sebagai rentang. Pembeda dari menu simple (harga+modal tunggal). */
const isParentMenu = (menu: Menu) => menu.kind === 'variant' || menu.kind === 'paket'

interface MenuJualTabProps {
  menus: Menu[]
  isLoading: boolean
  showInactive: boolean
  onShowInactiveChange: (value: boolean) => void
  focusMenuId: number | null
  clearFocus: () => void
}

export function MenuJualTab({
  menus,
  isLoading,
  showInactive,
  onShowInactiveChange,
  focusMenuId,
}: MenuJualTabProps) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()
  const isMobile = useIsMobile()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [types, setTypes] = useState<Set<StockType>>(
    () => new Set<StockType>(['portion', 'linked', 'nonStock'])
  )
  const [sortKey, setSortKey] = useState<MenuSortKey>('category')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null)
  const [creatingNew, setCreatingNew] = useState(false)
  const [historyMenuId, setHistoryMenuId] = useState<number | null>(null)

  // "Menu Jual" hanya menu jual (posVisible=true). SKU tersembunyi ada di tab Varian SKU.
  const visibleMenus = useMemo(() => menus.filter((menu) => menu.posVisible), [menus])

  // Resolve anak SKU dari FK (kebalikan buildParentMap). menusById untuk lookup Menu lengkap.
  const childrenMap = useMemo(() => buildChildrenMap(menus), [menus])
  const menusById = useMemo(() => {
    const map = new Map<number, Menu>()
    for (const menu of menus) {
      map.set(menu.id, menu)
    }
    return map
  }, [menus])

  const categories = useMemo(() => {
    const set = new Set(visibleMenus.map((menu) => menu.category))
    return Array.from(set).sort()
  }, [visibleMenus])

  const typeCounts = useMemo(() => {
    const counts: Record<StockType, number> = { portion: 0, linked: 0, nonStock: 0 }
    for (const menu of visibleMenus) {
      counts[menu.stockType]++
    }
    return counts
  }, [visibleMenus])

  const setSort = (nextSortKey: MenuSortKey) => {
    if (nextSortKey === sortKey) {
      setSortDir((direction) => (direction === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(nextSortKey)
      setSortDir('asc')
    }
  }
  const toggleType = (stockType: StockType) =>
    setTypes((previousTypes) => toggleStockType(previousTypes, stockType))

  const filtered = useMemo(() => {
    let list = visibleMenus.slice()
    if (categoryFilter !== 'all') {
      list = list.filter((menu) => menu.category === categoryFilter)
    }
    list = list.filter((menu) => types.has(menu.stockType))
    const query = search.trim().toLowerCase()
    if (query) {
      list = list.filter((menu) => menu.name.toLowerCase().includes(query))
    }
    const direction = sortDir === 'asc' ? 1 : -1
    const byName = (menuA: Menu, menuB: Menu) => menuA.name.localeCompare(menuB.name, 'id')
    list.sort((menuA, menuB) => {
      let comparison = 0
      if (sortKey === 'name') {
        comparison = byName(menuA, menuB)
      } else if (sortKey === 'price') {
        comparison = Number(menuA.price) - Number(menuB.price)
      } else {
        comparison = menuA.category.localeCompare(menuB.category, 'id')
      }
      if (comparison !== 0) {
        return comparison * direction
      }
      return byName(menuA, menuB)
    })
    return list
  }, [visibleMenus, categoryFilter, types, search, sortKey, sortDir])

  // [deactivateMenu / reactivateMenu] UPDATE menus SET is_active = 0/1 WHERE id = :id;
  const deactivate = useMutation({
    mutationFn: (id: number) => menuService.deactivate(id),
    onSuccess: () => {
      toast.success('Menu dinonaktifkan')
      queryClient.invalidateQueries({ queryKey: ['menus'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const reactivate = useMutation({
    mutationFn: (id: number) => menuService.reactivate(id),
    onSuccess: () => {
      toast.success('Menu diaktifkan kembali')
      queryClient.invalidateQueries({ queryKey: ['menus'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const handleDeactivate = async (menu: Menu) => {
    const confirmed = await confirm({
      title: `Nonaktifkan "${menu.name}"?`,
      description: 'Menu tidak akan tampil di POS sampai diaktifkan kembali.',
      confirmText: 'Ya, Nonaktifkan',
      tone: 'danger',
    })
    if (!confirmed) {
      return
    }
    deactivate.mutate(menu.id)
  }

  const categoryOptions: ComboboxOption[] = [
    { value: 'all', label: 'Semua kategori' },
    ...categories.map((category) => ({ value: category, label: category })),
  ]

  const columns: DataTableColumn<Menu>[] = [
    {
      key: 'name',
      header: (
        <SortableHeader
          label="Menu"
          active={sortKey === 'name'}
          dir={sortDir}
          onSort={() => setSort('name')}
        />
      ),
      cell: (menu) => (
        <div className="flex items-center gap-3">
          <MenuThumb menu={menu} />
          <div className={cn('min-w-0', !menu.isActive && 'opacity-60')}>
            <div className="font-medium text-neutral-900">{menu.name}</div>
            <div className="text-caption text-neutral-500 md:hidden">{menu.category}</div>
            <div className="flex flex-wrap gap-1 mt-1">
              {/* Penanda jenis menu (varian/paket). */}
              {menu.kind === 'variant' && (
                <Badge tone="primary" size="sm">
                  {menu.variants?.length ?? 0} varian
                </Badge>
              )}
              {menu.kind === 'paket' && (
                <Badge tone="primary" size="sm">
                  Paket
                </Badge>
              )}
              {!menu.isActive && <Badge tone="neutral" variant="outline" size="sm">Nonaktif</Badge>}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: (
        <SortableHeader
          label="Kategori"
          active={sortKey === 'category'}
          dir={sortDir}
          onSort={() => setSort('category')}
        />
      ),
      hideMobile: true,
      cell: (menu) => <span className="text-neutral-700">{menu.category}</span>,
    },
    {
      key: 'price',
      header: (
        <SortableHeader
          label="Harga"
          align="right"
          active={sortKey === 'price'}
          dir={sortDir}
          onSort={() => setSort('price')}
        />
      ),
      align: 'right',
      cell: (menu) => (
        <span className="font-semibold text-neutral-900 tabular-nums">
          {formatCurrency(menu.price)}
        </span>
      ),
    },
    {
      // Harga modal per menu. Menu simple → langsung dari menu. Menu varian/paket →
      // dihitung dari komponennya (rentang termurah–termahal).
      key: 'cost',
      header: 'Modal',
      align: 'right',
      hideMobile: true,
      // Modal diredam (neutral-500) jadi metadata pendukung - fokus visual ke Harga & Laba.
      cell: (menu) => {
        if (isParentMenu(menu)) {
          const costRange = computeMenuCost(menu, menusById)
          if (!costRange) {
            return <span className="text-neutral-300">-</span>
          }
          return (
            <span className="text-neutral-500 tabular-nums">
              {costRange.min === costRange.max
                ? formatCurrency(costRange.min)
                : `${formatCurrency(costRange.min)}–${formatCurrency(costRange.max)}`}
            </span>
          )
        }
        return (
          <span className="text-neutral-500 tabular-nums">
            {menu.cost != null && menu.cost > 0 ? formatCurrency(menu.cost) : '-'}
          </span>
        )
      },
    },
    {
      // Kolom Laba: untung (Rp) + margin% - warna by tanda (untung hijau / rugi merah).
      // Menu simple → satu angka (computeMargin). Variant/paket → RENTANG min–max antar
      // jenis (computeMenuLaba), karena harga & modalnya beragam per varian/pilihan.
      // Dasar modal sama dengan kolom Modal supaya angkanya sinkron.
      key: 'margin',
      header: 'Laba',
      align: 'right',
      hideMobile: true,
      cell: (menu) => {
        if (isParentMenu(menu)) {
          const laba = computeMenuLaba(menu, menusById)
          if (!laba) {
            return <span className="text-neutral-300">-</span>
          }
          const tone =
            laba.labaMin > 0
              ? 'text-success-700'
              : laba.labaMax < 0
                ? 'text-danger-700'
                : 'text-neutral-700'
          const labaText =
            laba.labaMin === laba.labaMax
              ? formatCurrency(laba.labaMin)
              : `${formatCurrency(laba.labaMin)}–${formatCurrency(laba.labaMax)}`
          const pctText =
            laba.pctMin === laba.pctMax ? `${laba.pctMin}%` : `${laba.pctMin}–${laba.pctMax}%`
          return (
            <span className={cn('font-medium tabular-nums', tone)}>
              {labaText}{' '}
              <span className="text-caption font-normal text-neutral-500">· {pctText}</span>
            </span>
          )
        }
        const margin = computeMargin(menu.price, menu.cost)
        if (!margin) {
          return <span className="text-neutral-300">-</span>
        }
        const tone =
          margin.laba > 0
            ? 'text-success-700'
            : margin.laba < 0
              ? 'text-danger-700'
              : 'text-neutral-700'
        return (
          <span className={cn('font-medium tabular-nums', tone)}>
            {formatLaba(margin.laba)}{' '}
            <span className="text-caption font-normal text-neutral-500">· {margin.pct}%</span>
          </span>
        )
      },
    },
    {
      key: 'stock',
      header: 'Stok',
      cell: (menu) => (
        <div>
          <div className="text-caption text-neutral-500">{STOCK_TYPE_LABEL[menu.stockType]}</div>
          {menu.stockType === 'portion' && (
            <div className="text-body-sm text-neutral-700 tabular-nums">
              {menu.portionStock?.currentQty ?? '-'} / min {menu.minStock ?? 0}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (menu) => (
        <div className="inline-flex items-center gap-1">
          {menu.stockType === 'portion' && (
            <Button
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight className="w-4 h-4" />}
              onClick={(event) => {
                event.stopPropagation()
                navigate('/stock?focusMenuId=' + menu.id)
              }}
            >
              Stok
            </Button>
          )}
          <IconButton
            label={`Riwayat modal ${menu.name}`}
            icon={<History />}
            variant="ghost"
            size="sm"
            onClick={() => setHistoryMenuId(menu.id)}
          />
          <IconButton
            label={`Edit ${menu.name}`}
            icon={<Pencil />}
            variant="ghost"
            size="sm"
            onClick={() => setEditingMenu(menu)}
          />
          {menu.isActive ? (
            <IconButton
              label={`Nonaktifkan ${menu.name}`}
              icon={<Trash2 />}
              variant="ghost"
              size="sm"
              onClick={() => handleDeactivate(menu)}
              className="text-danger-700 hover:bg-danger-50"
            />
          ) : (
            <IconButton
              label={`Aktifkan ${menu.name}`}
              icon={<RotateCcw />}
              variant="ghost"
              size="sm"
              onClick={() => reactivate.mutate(menu.id)}
              className="text-success-700 hover:bg-success-50"
            />
          )}
        </div>
      ),
    },
  ]

  // Baris detail per VARIAN: harga jual + modal + laba (datanya di menu.variants, bukan
  // di SKU stok). Modal & laba pakai dasar yang sama dengan computeMenuCost/Laba supaya
  // angkanya konsisten dengan kolom di baris induk.
  const renderVariantRows = (menu: Menu) => {
    const variants = (menu.variants ?? [])
      .slice()
      .sort((variantA, variantB) => variantA.displayOrder - variantB.displayOrder)
    if (variants.length === 0) {
      return <div className="px-3 py-2 text-caption text-neutral-500">Belum ada varian.</div>
    }
    return (
      <div className="bg-neutral-50/60 px-3 py-2 space-y-1.5">
        {variants.map((variant) => {
          const costSource = variant.costSourceMenuId ?? variant.stockTargetMenuId
          const modal = costSource != null ? menusById.get(costSource)?.cost ?? 0 : menu.cost ?? 0
          const laba = variant.price - modal
          const pct = variant.price > 0 ? Math.round((laba / variant.price) * 100) : 0
          const labaTone =
            laba > 0 ? 'text-success-700' : laba < 0 ? 'text-danger-700' : 'text-neutral-600'
          const stockSku =
            variant.stockTargetMenuId != null ? menusById.get(variant.stockTargetMenuId) : undefined
          const stockQty = stockSku?.portionStock?.currentQty ?? null
          return (
            <div
              key={variant.id}
              className="flex items-center justify-between gap-2 rounded-md bg-white border border-neutral-200/60 px-2.5 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-neutral-800 text-body-sm">
                  {variant.label}
                  {variant.isActive === false && (
                    <span className="ml-1.5 text-caption text-neutral-400">(nonaktif)</span>
                  )}
                </p>
                <p className="text-caption text-neutral-500">
                  Stok: {stockQty != null ? stockQty : 'tidak di-track'}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-semibold text-neutral-900 tabular-nums text-body-sm">
                  {formatCurrency(variant.price)}
                </p>
                <p className="text-caption tabular-nums">
                  <span className="text-neutral-500">modal {formatCurrency(modal)}</span>
                  {' · '}
                  <span className={labaTone}>
                    {formatLaba(laba)} · {pct}%
                  </span>
                </p>
              </div>
              {variant.stockTargetMenuId != null && stockSku?.stockType === 'portion' && (
                <Button
                  variant="outline"
                  size="sm"
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  onClick={() => navigate('/stock?focusMenuId=' + variant.stockTargetMenuId)}
                  className="shrink-0"
                >
                  Stok
                </Button>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  // Versi BARIS-TABEL (desktop): tiap varian jadi <tr> yang sel-selnya SEJAJAR kolom induk
  // (kosong · Nama · Kategori · Harga · Modal · Laba · Stok · aksi) supaya angkanya lurus
  // persis di bawah header. null kalau tak ada varian (jatuh ke blok biasa).
  const renderVariantTableRows = (menu: Menu) => {
    const variants = (menu.variants ?? [])
      .slice()
      .sort((variantA, variantB) => variantA.displayOrder - variantB.displayOrder)
    if (variants.length === 0) {
      return null
    }
    return variants.map((variant) => {
      const costSource = variant.costSourceMenuId ?? variant.stockTargetMenuId
      const modal = costSource != null ? menusById.get(costSource)?.cost ?? 0 : menu.cost ?? 0
      const laba = variant.price - modal
      const pct = variant.price > 0 ? Math.round((laba / variant.price) * 100) : 0
      const labaTone =
        laba > 0 ? 'text-success-700' : laba < 0 ? 'text-danger-700' : 'text-neutral-600'
      const stockSku =
        variant.stockTargetMenuId != null ? menusById.get(variant.stockTargetMenuId) : undefined
      const stockQty = stockSku?.portionStock?.currentQty ?? null
      return (
        <tr key={variant.id} className="bg-neutral-50/40 border-t border-neutral-100">
          <td className="w-8" aria-hidden />
          <td className="px-3 py-2">
            <span className="text-body-sm text-neutral-700">
              <span className="text-neutral-400">| </span>
              {variant.label}
              {variant.isActive === false && (
                <span className="ml-1.5 text-caption text-neutral-400">(nonaktif)</span>
              )}
            </span>
          </td>
          <td className="px-3 py-2 text-caption text-neutral-400">varian</td>
          <td className="px-3 py-2 text-right font-medium text-neutral-900 tabular-nums">
            {formatCurrency(variant.price)}
          </td>
          <td className="px-3 py-2 text-right text-neutral-500 tabular-nums">
            {formatCurrency(modal)}
          </td>
          <td className={cn('px-3 py-2 text-right font-medium tabular-nums', labaTone)}>
            {formatLaba(laba)}{' '}
            <span className="text-caption font-normal text-neutral-500">· {pct}%</span>
          </td>
          <td className="px-3 py-2 text-neutral-700 tabular-nums text-body-sm">
            {stockQty != null ? stockQty : <span className="text-neutral-300">–</span>}
          </td>
          <td className="px-3 py-2 text-right">
            {variant.stockTargetMenuId != null && stockSku?.stockType === 'portion' && (
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={() => navigate('/stock?focusMenuId=' + variant.stockTargetMenuId)}
              >
                Stok
              </Button>
            )}
          </td>
        </tr>
      )
    })
  }

  // Render anak SKU (resolve childrenMap → menusById). Dipakai expandable.renderExpanded.
  const renderExpanded = (menu: Menu) => {
    // Menu varian: tampilkan tiap VARIAN (harga jual + modal + laba). Selain itu (paket):
    // tampilkan komponen SKU seperti biasa. (Versi mobile / fallback non-sejajar.)
    if (menu.kind === 'variant') {
      return renderVariantRows(menu)
    }
    const childIds = childrenMap.get(menu.id) ?? []
    const children = childIds
      .map((id) => menusById.get(id))
      .filter((child): child is Menu => child != null)
    if (children.length === 0) {
      return (
        <div className="px-3 py-2 text-caption text-neutral-500">Tidak ada anak SKU.</div>
      )
    }
    return (
      <div className="bg-neutral-50/60 px-3 py-2 space-y-1.5">
        {children.map((child) => {
          const portionStock = child.portionStock
          const isLow = portionStock ? portionStock.currentQty <= portionStock.minStock : false
          return (
            <div
              key={child.id}
              className="flex items-center justify-between gap-2 rounded-md bg-white border border-neutral-200/60 px-2.5 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-neutral-800 text-body-sm">{child.name}</p>
                <p className="text-caption text-neutral-500">{child.category}</p>
              </div>
              <div className="text-right shrink-0">
                {child.stockType === 'portion' && portionStock ? (
                  <span
                    className={cn(
                      'font-semibold tabular-nums text-body-sm',
                      portionStock.currentQty <= 0
                        ? 'text-danger-700'
                        : isLow
                          ? 'text-warning-700'
                          : 'text-neutral-900'
                    )}
                  >
                    {portionStock.currentQty}
                  </span>
                ) : (
                  <span className="text-neutral-300">-</span>
                )}
              </div>
              <div className="text-right shrink-0 text-caption text-neutral-700 tabular-nums w-16">
                {child.cost != null ? formatCurrency(child.cost) : '-'}
              </div>
              <div className="inline-flex items-center gap-1 shrink-0">
                {child.stockType === 'portion' && (
                  <Button
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    onClick={() => navigate('/stock?focusMenuId=' + child.id)}
                  >
                    Stok
                  </Button>
                )}
                <IconButton
                  label={`Edit ${child.name}`}
                  icon={<Pencil />}
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingMenu(child)}
                />
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // Effect 1: when a focus target arrives that isn't in the current filtered view, clear local
  // filters so it becomes visible. Deps intentionally only [focusMenuId] - we read filter state
  // lazily here; adding filtered/types as deps would re-fire and wipe filters as the user types.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (focusMenuId == null) {
      return
    }
    if (filtered.some((menu) => menu.id === focusMenuId)) {
      return
    }
    setSearch('')
    setCategoryFilter('all')
    const target = visibleMenus.find((menu) => menu.id === focusMenuId)
    if (target && !types.has(target.stockType)) {
      setTypes(new Set<StockType>(['portion', 'linked', 'nonStock']))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMenuId])

  // Effect 2: begitu baris yang difokuskan sudah ada di layar, gulir ke sana.
  // Sorot (ring biru) sengaja DIBIARKAN menetap selama ?focusMenuId masih di URL —
  // tidak dihapus otomatis setelah beberapa detik supaya tidak terasa "tiba-tiba hilang".
  // Re-runs saat `filtered` berubah (filter masih reset) sampai barisnya muncul.
  useEffect(() => {
    if (focusMenuId == null) {
      return
    }
    const element = document.getElementById('katalog-row-' + focusMenuId)
    if (!element) {
      return // belum render (filter masih reset) - jalan lagi saat `filtered` berubah
    }
    element.scrollIntoView({ block: 'center' })
  }, [focusMenuId, filtered])

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 space-y-3">
      <FilterToolbar
        search={{ value: search, onChange: setSearch, placeholder: 'Cari menu…' }}
        filters={
          <>
            <Combobox
              hideLabel
              label="Filter kategori"
              value={categoryFilter}
              onValueChange={setCategoryFilter}
              options={categoryOptions}
              searchPlaceholder="Cari kategori..."
              containerClassName="min-w-[12rem]"
            />
            <Checkbox
              label="Tampilkan nonaktif"
              checked={showInactive}
              onCheckedChange={onShowInactiveChange}
            />
          </>
        }
        chipFilters={<MenuTypeFilter selected={types} counts={typeCounts} onToggle={toggleType} />}
        sortControl={
          isMobile ? (
            <Combobox
              hideLabel
              label="Urutkan"
              value={sortKey}
              onValueChange={(value) => setSort(value as MenuSortKey)}
              options={MENU_SORT_OPTIONS}
              containerClassName="w-[12rem] shrink-0"
            />
          ) : undefined
        }
        actions={
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => setCreatingNew(true)}
          >
            Menu
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={isLoading ? undefined : filtered}
        isLoading={isLoading}
        rowKey={(menu) => menu.id}
        rowId={(menu) => 'katalog-row-' + menu.id}
        rowClassName={(menu) =>
          menu.id === focusMenuId ? 'ring-2 ring-primary-400 ring-inset' : undefined
        }
        expandable={{
          canExpand: (menu) => menu.kind === 'variant' || menu.kind === 'paket',
          renderExpanded,
          // Desktop: varian tampil sebagai baris sejajar kolom; paket pakai blok biasa (null).
          renderExpandedRows: (menu) =>
            menu.kind === 'variant' ? renderVariantTableRows(menu) : null,
        }}
        emptyTitle="Belum ada menu"
        emptyDescription={
          search || categoryFilter !== 'all'
            ? 'Tidak ada menu cocok dengan filter.'
            : 'Tambah menu jual lewat tombol Menu.'
        }
        mobileCard={(menu) => {
          // Laba: varian/paket = rentang (computeMenuLaba), simple = satu angka (computeMargin).
          const parentLaba = isParentMenu(menu) ? computeMenuLaba(menu, menusById) : null
          const margin = isParentMenu(menu) ? null : computeMargin(menu.price, menu.cost)
          let labaText: string | null = null
          let labaTone = ''
          if (parentLaba) {
            const labaRp =
              parentLaba.labaMin === parentLaba.labaMax
                ? formatCurrency(parentLaba.labaMin)
                : `${formatCurrency(parentLaba.labaMin)}–${formatCurrency(parentLaba.labaMax)}`
            const labaPct =
              parentLaba.pctMin === parentLaba.pctMax
                ? `${parentLaba.pctMin}%`
                : `${parentLaba.pctMin}–${parentLaba.pctMax}%`
            labaText = `${labaRp} · ${labaPct}`
            labaTone =
              parentLaba.labaMin > 0
                ? 'text-success-700'
                : parentLaba.labaMax < 0
                  ? 'text-danger-700'
                  : 'text-neutral-600'
          } else if (margin) {
            labaText = `${formatLaba(margin.laba)} · ${margin.pct}%`
            labaTone =
              margin.laba > 0
                ? 'text-success-700'
                : margin.laba < 0
                  ? 'text-danger-700'
                  : 'text-neutral-600'
          }
          return (
            <div className={cn(!menu.isActive && 'opacity-60', 'space-y-1.5')}>
              <div className="flex items-start gap-2.5">
                <MenuThumb menu={menu} />
                <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-neutral-900">{menu.name}</p>
                    <p className="text-caption text-neutral-500">{menu.category}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {/* Penanda jenis menu. */}
                      {menu.kind === 'variant' && (
                        <Badge tone="primary" size="sm">{menu.variants?.length ?? 0} varian</Badge>
                      )}
                      {menu.kind === 'paket' && (
                        <Badge tone="primary" size="sm">Paket</Badge>
                      )}
                      {menu.stockType === 'portion' && (
                        <Badge tone="neutral" size="sm">
                          {menu.portionStock?.currentQty ?? 0}/{menu.minStock ?? 0}
                        </Badge>
                      )}
                      {!menu.isActive && <Badge tone="neutral" variant="outline" size="sm">Nonaktif</Badge>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold text-neutral-900 tabular-nums">
                      {formatCurrency(menu.price)}
                    </p>
                    {labaText && (
                      <p className={cn('text-caption tabular-nums', labaTone)}>
                        laba {labaText}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-1 pt-1.5 border-t border-neutral-100">
                {menu.stockType === 'portion' && (
                  <Button
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    onClick={() => navigate('/stock?focusMenuId=' + menu.id)}
                  >
                    Stok
                  </Button>
                )}
                <IconButton label="Riwayat modal" icon={<History />} variant="ghost" size="sm" onClick={() => setHistoryMenuId(menu.id)} />
                <IconButton label="Edit" icon={<Pencil />} variant="ghost" size="sm" onClick={() => setEditingMenu(menu)} />
                {menu.isActive ? (
                  <IconButton
                    label="Nonaktifkan"
                    icon={<Trash2 />}
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeactivate(menu)}
                    className="text-danger-700"
                  />
                ) : (
                  <IconButton
                    label="Aktifkan"
                    icon={<RotateCcw />}
                    variant="ghost"
                    size="sm"
                    onClick={() => reactivate.mutate(menu.id)}
                    className="text-success-700"
                  />
                )}
              </div>
            </div>
          )
        }}
      />

      {(creatingNew || editingMenu) && (
        <MenuFormModal
          existing={editingMenu}
          onClose={() => {
            setCreatingNew(false)
            setEditingMenu(null)
          }}
          onSuccess={() => {
            setCreatingNew(false)
            setEditingMenu(null)
            queryClient.invalidateQueries({ queryKey: ['menus'] })
          }}
        />
      )}

      {historyMenuId != null && (
        <CostHistoryDrawer menuId={historyMenuId} onClose={() => setHistoryMenuId(null)} />
      )}
    </div>
  )
}
