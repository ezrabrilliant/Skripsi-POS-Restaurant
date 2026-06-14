// VarianSkuTab.tsx - tab "Varian SKU" untuk Katalog Menu (REV UX elevation).
// Daftar datar semua SKU posVisible=false (termasuk yatim & multi-induk).
// Induk = LINK teks klikable (D4) → tab Menu Jual + focusMenuId. Yatim = badge warning.
// Query + showInactive dimiliki host (MenuPage); tab ini menerima props.
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Plus, Pencil, History, ArrowRight } from 'lucide-react'
import type { Menu } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import {
  Combobox,
  Checkbox,
  Badge,
  Button,
  IconButton,
  DataTable,
  FilterToolbar,
  type DataTableColumn,
  type ComboboxOption,
} from '@/design-system/primitives'
import { MenuFormModal } from '@/components/MenuFormModal'
import { CostHistoryDrawer } from '@/components/menu/CostHistoryDrawer'
import { buildParentMap, parentBadgeLabel } from '@/components/menu/menuTree'

interface VarianSkuTabProps {
  menus: Menu[]
  isLoading: boolean
  showInactive: boolean
  onShowInactiveChange: (value: boolean) => void
  focusMenuId: number | null
  clearFocus: () => void
}

export function VarianSkuTab({
  menus,
  isLoading,
  showInactive,
  onShowInactiveChange,
  focusMenuId,
  clearFocus,
}: VarianSkuTabProps) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null)
  const [historyMenuId, setHistoryMenuId] = useState<number | null>(null)
  const [creatingSku, setCreatingSku] = useState(false)

  // parentMap dari SELURUH menu (induk = menu visible), lalu tampilkan yang hidden.
  const parentMap = useMemo(() => buildParentMap(menus), [menus])
  const hidden = useMemo(() => menus.filter((menu) => !menu.posVisible), [menus])

  const categories = useMemo(
    () => Array.from(new Set(hidden.map((menu) => menu.category))).sort(),
    [hidden],
  )

  const filtered = useMemo(() => {
    let list = hidden.slice()
    if (categoryFilter !== 'all') {
      list = list.filter((menu) => menu.category === categoryFilter)
    }
    const query = search.trim().toLowerCase()
    if (query) {
      list = list.filter((menu) => menu.name.toLowerCase().includes(query))
    }
    list.sort(
      (menuA, menuB) =>
        menuA.category.localeCompare(menuB.category, 'id') || menuA.name.localeCompare(menuB.name, 'id'),
    )
    return list
  }, [hidden, categoryFilter, search])

  const categoryOptions: ComboboxOption[] = [
    { value: 'all', label: 'Semua kategori' },
    ...categories.map((category) => ({ value: category, label: category })),
  ]

  const columns: DataTableColumn<Menu>[] = [
    {
      key: 'name',
      header: 'Nama SKU',
      cell: (menu) => (
        <div className={cn(!menu.isActive && 'opacity-60')}>
          <div className="font-medium text-neutral-900">{menu.name}</div>
          <div className="text-caption text-neutral-500 md:hidden">{menu.category}</div>
          {!menu.isActive && (
            <Badge tone="neutral" variant="outline" size="sm">
              Nonaktif
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'parent',
      header: 'Induk',
      cell: (menu) => {
        const parents = parentMap.get(menu.id) ?? []
        if (parents.length === 0)
          return (
            <Badge tone="warning" variant="outline" size="sm">
              tanpa induk
            </Badge>
          )
        return (
          <button
            type="button"
            title={parents.map((parent) => parent.name).join(', ')}
            onClick={(event) => {
              event.stopPropagation()
              navigate('/menu?tab=jual&focusMenuId=' + parents[0].id)
            }}
            className="text-primary-700 hover:underline text-body-sm"
          >
            {parentBadgeLabel(parents)}
          </button>
        )
      },
    },
    {
      key: 'category',
      header: 'Kategori',
      hideMobile: true,
      cell: (menu) => <span className="text-neutral-700">{menu.category}</span>,
    },
    {
      key: 'stock',
      header: 'Stok',
      align: 'right',
      cell: (menu) => {
        if (menu.stockType !== 'portion' || !menu.portionStock)
          return <span className="text-neutral-300">-</span>
        const { currentQty, minStock } = menu.portionStock
        const isLow = currentQty <= minStock
        return (
          <span
            className={cn(
              'font-semibold tabular-nums',
              currentQty <= 0
                ? 'text-danger-700'
                : isLow
                  ? 'text-warning-700'
                  : 'text-neutral-900',
            )}
          >
            {currentQty}
          </span>
        )
      },
    },
    {
      key: 'cost',
      header: 'Modal',
      align: 'right',
      cell: (menu) => (
        <span className="text-neutral-700 tabular-nums">
          {menu.cost != null ? formatCurrency(menu.cost) : '-'}
        </span>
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
        </div>
      ),
    },
  ]

  // Effect 1: when a focus target arrives that isn't in the current filtered view, clear local
  // filters so it becomes visible. Deps intentionally only [focusMenuId] - we read filter state
  // lazily here; adding filtered as a dep would re-fire and wipe filters as the user types.
  useEffect(() => {
    if (focusMenuId == null) {
      return
    }
    if (filtered.some((menu) => menu.id === focusMenuId)) {
      return
    }
    setSearch('')
    setCategoryFilter('all')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMenuId])

  // Effect 2: once the focused row is actually in the DOM, scroll to it and clear the param after
  // 2s. Re-runs when `filtered` changes (filters still resetting) until the row appears.
  // clearTimeout cleanup is correctly returned from the effect - NOT swallowed inside setTimeout.
  useEffect(() => {
    if (focusMenuId == null) {
      return
    }
    const element = document.getElementById('katalog-row-' + focusMenuId)
    if (!element) {
      return // not yet rendered (filters still resetting) - re-runs when `filtered` changes
    }
    element.scrollIntoView({ block: 'center' })
    const timer = setTimeout(clearFocus, 2000)
    return () => clearTimeout(timer)
  }, [focusMenuId, filtered, clearFocus])

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 space-y-3">
      <FilterToolbar
        search={{ value: search, onChange: setSearch, placeholder: 'Cari SKU…' }}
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
        actions={
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => setCreatingSku(true)}
          >
            SKU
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
        emptyTitle="Belum ada SKU varian"
        emptyDescription={
          search || categoryFilter !== 'all'
            ? 'Tidak ada SKU cocok dengan filter.'
            : 'SKU tersembunyi muncul di sini saat ada menu varian/paket.'
        }
        mobileCard={(menu) => {
          const parents = parentMap.get(menu.id) ?? []
          return (
            <div className={cn(!menu.isActive && 'opacity-60', 'space-y-1.5')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-neutral-900">{menu.name}</p>
                  <p className="text-caption text-neutral-500">{menu.category}</p>
                  {/* Mobile: tampilkan nama induk penuh (jangan andalkan tooltip hover). */}
                  {parents.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => navigate('/menu?tab=jual&focusMenuId=' + parents[0].id)}
                      className="text-primary-700 hover:underline text-caption text-left"
                    >
                      ↑ {parents.map((parent) => parent.name).join(', ')}
                    </button>
                  ) : (
                    <Badge tone="warning" variant="outline" size="sm">
                      tanpa induk
                    </Badge>
                  )}
                  <div className="flex flex-wrap gap-1 mt-1">
                    {menu.stockType === 'portion' && menu.portionStock && (
                      <Badge tone="neutral" size="sm">
                        stok {menu.portionStock.currentQty}
                      </Badge>
                    )}
                    {!menu.isActive && (
                      <Badge tone="neutral" variant="outline" size="sm">
                        Nonaktif
                      </Badge>
                    )}
                  </div>
                </div>
                <p className="text-right shrink-0 text-body-sm text-neutral-700 tabular-nums">
                  {menu.cost != null ? formatCurrency(menu.cost) : '-'}
                </p>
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
                <IconButton
                  label="Riwayat modal"
                  icon={<History />}
                  variant="ghost"
                  size="sm"
                  onClick={() => setHistoryMenuId(menu.id)}
                />
                <IconButton
                  label="Edit"
                  icon={<Pencil />}
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingMenu(menu)}
                />
              </div>
            </div>
          )
        }}
      />

      {editingMenu && (
        <MenuFormModal
          existing={editingMenu}
          onClose={() => setEditingMenu(null)}
          onSuccess={() => {
            setEditingMenu(null)
            queryClient.invalidateQueries({ queryKey: ['menus'] })
          }}
        />
      )}

      {creatingSku && (
        <MenuFormModal
          existing={null}
          createSku
          onClose={() => setCreatingSku(false)}
          onSuccess={() => {
            setCreatingSku(false)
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
