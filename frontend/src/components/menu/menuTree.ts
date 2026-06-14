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
