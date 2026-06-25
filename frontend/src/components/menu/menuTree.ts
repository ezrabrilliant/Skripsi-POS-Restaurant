import type { Menu } from '@/types'

export interface ParentRef { id: number; name: string }

export function buildParentMap(menus: Menu[]): Map<number, ParentRef[]> {
  const map = new Map<number, ParentRef[]>()
  const add = (skuId: number | null, parent: ParentRef) => {
    if (skuId == null) {
      return
    }
    const list = map.get(skuId)
    if (list) {
      if (!list.some((existingParent) => existingParent.id === parent.id)) {
        list.push(parent)
      }
    } else {
      map.set(skuId, [parent])
    }
  }
  for (const menu of menus) {
    const parentRef: ParentRef = { id: menu.id, name: menu.name }
    if (menu.kind === 'variant') {
      for (const variant of menu.variants ?? []) {
        add(variant.stockTargetMenuId, parentRef)
        add(variant.costSourceMenuId, parentRef)
      }
    } else if (menu.kind === 'paket') {
      for (const component of menu.paketComponents ?? []) {
        add(component.targetMenuId, parentRef)
        for (const choiceOption of component.choiceOptions) {
          add(choiceOption.targetMenuId, parentRef)
        }
      }
    }
  }
  return map
}

export function buildChildrenMap(menus: Menu[]): Map<number, number[]> {
  const map = new Map<number, number[]>()
  const add = (parentId: number, childId: number | null) => {
    if (childId == null) {
      return
    }
    const list = map.get(parentId)
    if (list) {
      if (!list.includes(childId)) {
        list.push(childId)
      }
    } else {
      map.set(parentId, [childId])
    }
  }
  for (const menu of menus) {
    if (menu.kind === 'variant') {
      for (const variant of menu.variants ?? []) {
        add(menu.id, variant.stockTargetMenuId)
        add(menu.id, variant.costSourceMenuId)
      }
    } else if (menu.kind === 'paket') {
      for (const component of menu.paketComponents ?? []) {
        add(menu.id, component.targetMenuId)
        for (const choiceOption of component.choiceOptions) {
          add(menu.id, choiceOption.targetMenuId)
        }
      }
    }
  }
  return map
}

export function parentBadgeLabel(parents: ParentRef[]): string {
  if (parents.length === 0) {
    return ''
  }
  const [first, ...rest] = parents
  return rest.length > 0 ? '↑ ' + first.name + ' +' + rest.length : '↑ ' + first.name
}

export interface CostRange {
  min: number
  max: number
}

/**
 * COGS terhitung untuk menu varian/paket dari modal SKU komponennya (untuk DISPLAY
 * di katalog - induk variant/paket nyimpan cost=0, modal hidup di SKU/komponen).
 * - simple → null (pakai `m.cost` langsung).
 * - variant → rentang min..max modal antar jenis aktif. Sumber tiap jenis:
 *   `costSourceMenuId ?? stockTargetMenuId`, fallback modal induk kalau tak tertaut.
 * - paket → fixed (Σ modal komponen × qty) + slot pilihan (rentang min..max antar opsi).
 * Mirror longgar dari backend `resolveCostComponents`; hitungan eksak per-order di backend.
 */
export function computeMenuCost(menu: Menu, menuById: Map<number, Menu>): CostRange | null {
  const costOf = (id: number | null | undefined): number =>
    id == null ? 0 : menuById.get(id)?.cost ?? 0

  if (menu.kind === 'variant') {
    const variants = (menu.variants ?? []).filter((variant) => variant.isActive !== false)
    if (variants.length === 0) {
      return null
    }
    const costs = variants.map((variant) => {
      const costSource = variant.costSourceMenuId ?? variant.stockTargetMenuId
      return costSource != null ? costOf(costSource) : menu.cost ?? 0
    })
    return { min: Math.min(...costs), max: Math.max(...costs) }
  }

  if (menu.kind === 'paket') {
    const components = menu.paketComponents ?? []
    if (components.length === 0) {
      return null
    }
    let fixed = 0
    let choiceMin = 0
    let choiceMax = 0
    for (const component of components) {
      if (component.kind === 'fixed') {
        fixed += costOf(component.targetMenuId) * (component.qty > 0 ? component.qty : 1)
      } else {
        const optionCosts = component.choiceOptions.map((option) => costOf(option.targetMenuId))
        if (optionCosts.length > 0) {
          choiceMin += Math.min(...optionCosts)
          choiceMax += Math.max(...optionCosts)
        }
      }
    }
    return { min: fixed + choiceMin, max: fixed + choiceMax }
  }

  return null
}

export interface LabaRange {
  // Untung (Rp) terendah & tertinggi antar jenis.
  labaMin: number
  labaMax: number
  // Margin (%) terendah & tertinggi antar jenis.
  pctMin: number
  pctMax: number
}

/**
 * Laba (untung) terhitung untuk menu varian/paket sebagai RENTANG min..max antar jenis.
 * Padanan computeMenuCost, tapi untuk laba = harga − modal + margin persen. Dasar MODAL
 * sengaja identik dengan computeMenuCost supaya kolom Laba & Modal di katalog sinkron.
 *   - simple → null (View pakai computeMargin(menu.price, menu.cost) langsung).
 *   - variant → tiap varian aktif: harga varian − modalnya.
 *   - paket → tiap kombinasi pilihan: (harga dasar + Σ upcharge) − (Σ modal komponen).
 */
export function computeMenuLaba(menu: Menu, menuById: Map<number, Menu>): LabaRange | null {
  const pricing = enumerateMenuPricing(menu, menuById)
  if (pricing === null || pricing.length === 0) {
    return null
  }
  const labaValues = pricing.map((jenis) => jenis.price - jenis.cost)
  const percentValues = pricing.map((jenis) =>
    jenis.price > 0 ? Math.round(((jenis.price - jenis.cost) / jenis.price) * 100) : 0,
  )
  return {
    labaMin: Math.min(...labaValues),
    labaMax: Math.max(...labaValues),
    pctMin: Math.min(...percentValues),
    pctMax: Math.max(...percentValues),
  }
}

interface JenisPricing {
  price: number
  cost: number
}

// Daftar "jenis" (pasangan harga + modal) yang mungkin dari sebuah menu varian/paket,
// dipakai untuk menurunkan rentang laba. null untuk menu simple.
function enumerateMenuPricing(menu: Menu, menuById: Map<number, Menu>): JenisPricing[] | null {
  const costOf = (id: number | null | undefined): number =>
    id == null ? 0 : menuById.get(id)?.cost ?? 0

  if (menu.kind === 'variant') {
    const variants = (menu.variants ?? []).filter((variant) => variant.isActive !== false)
    if (variants.length === 0) {
      return null
    }
    return variants.map((variant) => {
      const costSource = variant.costSourceMenuId ?? variant.stockTargetMenuId
      const cost = costSource != null ? costOf(costSource) : menu.cost ?? 0
      return {
        price: variant.price,
        cost,
      }
    })
  }

  if (menu.kind === 'paket') {
    const components = menu.paketComponents ?? []
    if (components.length === 0) {
      return null
    }
    // Mulai dari paket "kosong": harga dasar paket, modal 0. Tiap komponen menambah
    // modal (fixed) atau menggandakan kombinasi per opsi (choice = harga +upcharge, +modal).
    let combinations: JenisPricing[] = [{ price: menu.price, cost: 0 }]
    for (const component of components) {
      if (component.kind === 'fixed') {
        const addedCost = costOf(component.targetMenuId) * (component.qty > 0 ? component.qty : 1)
        combinations = combinations.map((combination) => ({
          price: combination.price,
          cost: combination.cost + addedCost,
        }))
      } else {
        if (component.choiceOptions.length === 0) {
          continue
        }
        const expanded: JenisPricing[] = []
        for (const combination of combinations) {
          for (const option of component.choiceOptions) {
            expanded.push({
              price: combination.price + option.upcharge,
              cost: combination.cost + costOf(option.targetMenuId),
            })
          }
        }
        combinations = expanded
      }
    }
    return combinations
  }

  return null
}
