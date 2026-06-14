// REV 2.3 MenuGrid - display menu cards grouped per category dengan filter pencarian.
// onClick delegate ke parent (POSPage): variant/paket → buka VariantPickerModal;
// simple → langsung addItem.
// REV 2.10: hanya render menu posVisible !== false (SKU stok granular hidden);
// badge kind variant/paket; routing per kind di POSPage.

import { useMemo, useState } from 'react'
import { Search, UtensilsCrossed } from 'lucide-react'
import type { Menu } from '@/types'
import { formatCurrency, cn } from '@/lib/utils'
import { Input, EmptyState, Skeleton, Badge, Tabs } from '@/design-system/primitives'
import { useDebounce } from '@/design-system/hooks/useDebounce'
import { useStock } from '@/hooks/useStock'

interface Props {
  menus: Menu[]
  onMenuClick: (menu: Menu) => void
  loading?: boolean
}

// `remaining` = stok tersisa setelah dikurangi yang sudah di cart (untuk portion menu).
function stockBadge(
  menu: Menu,
  remaining: number,
): { text: string; tone: 'success' | 'warning' | 'danger' } | null {
  if (menu.stockType !== 'portion') {
    return null
  }
  const min = menu.portionStock?.minStock ?? 0
  if (remaining <= 0) {
    return { text: 'Habis', tone: 'danger' }
  }
  if (remaining <= min) {
    return { text: `Sisa ${remaining}`, tone: 'warning' }
  }
  return { text: `${remaining}`, tone: 'success' }
}

export default function MenuGrid({ menus, onMenuClick, loading }: Props) {
  const [searchRaw, setSearchRaw] = useState('')
  const search = useDebounce(searchRaw, 180)
  const [activeCategory, setActiveCategory] = useState<string | 'all'>('all')

  // Akses stok terpusat: sisa & status habis yang sudah memperhitungkan isi cart.
  const stock = useStock()

  const categories = useMemo(() => {
    // Sort kategori by total salesCount per kategori (desc) supaya kategori
    // terlaris muncul kiri. Tiebreak alfabet. Kalau backend belum kirim
    // salesCount (mis. cache lama), fallback ke alfabet murni.
    const totals = new Map<string, number>()
    for (const menu of menus) {
      totals.set(menu.category, (totals.get(menu.category) ?? 0) + (menu.salesCount ?? 0))
    }
    return Array.from(totals.keys()).sort((categoryA, categoryB) => {
      const salesDifference = (totals.get(categoryB) ?? 0) - (totals.get(categoryA) ?? 0)
      if (salesDifference !== 0) {
        return salesDifference
      }
      return categoryA.localeCompare(categoryB)
    })
  }, [menus])

  // Daftar menu yang tampil: filter (aktif + posVisible + kategori + pencarian),
  // lalu urutkan. Dihitung tiap render - daftar kecil, dan status "habis" harus
  // selalu ikut isi cart terkini (lewat useStock).
  let visibleMenus = menus.filter((menu) => menu.isActive && menu.posVisible !== false)
  if (activeCategory !== 'all') {
    visibleMenus = visibleMenus.filter((menu) => menu.category === activeCategory)
  }
  if (search.trim()) {
    const query = search.toLowerCase()
    visibleMenus = visibleMenus.filter((menu) => menu.name.toLowerCase().includes(query))
  }
  // Urutan: menu habis didorong ke bawah, lalu terlaris (salesCount) di atas,
  // alfabet sebagai tiebreaker. salesCount dikirim backend via includePopularity.
  const filtered = [...visibleMenus].sort((menuA, menuB) => {
    const menuAOutOfStock = stock.isMenuSoldOut(menuA)
    const menuBOutOfStock = stock.isMenuSoldOut(menuB)
    // Level 1: status stok. Yang habis (true) didorong ke bawah.
    if (menuAOutOfStock !== menuBOutOfStock) {
      return menuAOutOfStock ? 1 : -1
    }
    const menuASales = menuA.salesCount ?? 0
    const menuBSales = menuB.salesCount ?? 0
    // Level 2: kalau status stok sama, bandingkan penjualan. Terlaris di atas.
    if (menuASales !== menuBSales) {
      return menuBSales - menuASales
    }
    // Level 3: kalau penjualan sama, urut alfabet.
    return menuA.name.localeCompare(menuB.name)
  })

  const categoryItems = useMemo(
    () => [
      { value: 'all', label: 'Semua' },
      ...categories.map((category) => ({ value: category, label: category })),
    ],
    [categories]
  )

  return (
    // REV 2.4 fix mobile cut-off: flex-1 + min-h-0 supaya MenuGrid TIDAK overflow
    // parent flex-col (h-full sebelumnya = 100% parent → overflow di-luar header
    // dan bottom nav). flex-1 = fill remaining space setelah sibling header.
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Sticky filter bar */}
      <div className="sticky top-0 bg-neutral-100/95 backdrop-blur z-sticky px-3 py-2.5 space-y-2 border-b border-neutral-200/60">
        <Input
          type="search"
          inputMode="search"
          value={searchRaw}
          onChange={(event) => setSearchRaw(event.target.value)}
          placeholder="Cari menu…"
          leftIcon={<Search />}
          aria-label="Cari menu"
        />
        <Tabs
          value={activeCategory}
          onValueChange={(value) => setActiveCategory(value as string)}
          items={categoryItems}
          variant="segmented"
          scrollable
        />
      </div>

      {/* Grid content */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-44" rounded="lg" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed />}
            title={search ? 'Tidak ada menu cocok' : 'Belum ada menu di kategori ini'}
            description={search ? 'Coba kata kunci lain.' : 'Owner bisa tambah menu di halaman Menu.'}
          />
        ) : (
          <div className="grid grid-cols-2 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filtered.map((menu) => {
              // Sisa stok (sudah dikurangi isi cart) untuk badge; status habis untuk disable kartu.
              const remaining = stock.remainingForMenu(menu.id)
              const isOutOfStock = stock.isMenuSoldOut(menu)
              const badge = stockBadge(menu, remaining ?? 0)
              // REV 2.10: badge kind dari menu.kind (data-driven), bukan subOptions JSON.
              const kindBadge =
                menu.kind === 'paket'
                  ? 'Paket'
                  : menu.kind === 'variant'
                    ? 'Varian'
                    : null
              return (
                <button
                  key={menu.id}
                  onClick={() => onMenuClick(menu)}
                  disabled={isOutOfStock}
                  className={cn(
                    'group bg-white rounded-xl p-3 text-left border border-neutral-200/60',
                    'transition-all duration-fast active:scale-[0.97]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 focus-visible:ring-offset-1',
                    isOutOfStock
                      ? 'opacity-60 cursor-not-allowed'
                      : 'hover:border-primary-300 hover:shadow-sm'
                  )}
                >
                  <div className="aspect-square w-full mb-2 bg-neutral-100 rounded-lg overflow-hidden">
                    {menu.imageUrl ? (
                      <img
                        src={menu.imageUrl}
                        alt={menu.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-300">
                        <UtensilsCrossed className="w-7 h-7" />
                      </div>
                    )}
                  </div>
                  <p className="text-body-sm font-medium text-neutral-900 line-clamp-2 min-h-[2.5rem]">
                    {menu.name}
                  </p>
                  <p className="text-body font-semibold text-primary-700 mt-1 tabular-nums">
                    {formatCurrency(menu.price)}
                  </p>
                  {(kindBadge || badge) && (
                    <div className="mt-2 flex items-center gap-1 flex-wrap">
                      {kindBadge && (
                        <Badge tone="primary" size="sm" variant="soft">
                          {kindBadge}
                        </Badge>
                      )}
                      {badge && (
                        <Badge tone={badge.tone} size="sm" variant="soft">
                          {badge.text}
                        </Badge>
                      )}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
