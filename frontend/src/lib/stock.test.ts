import { describe, it, expect } from 'vitest'
import type { Menu, CartItem } from '@/types'
import {
  resolveStockUsage,
  reservedStockByMenu,
  stockRemaining,
  isSoldOut,
  usageAtStockLimit,
} from './stock'

describe('resolveStockUsage', () => {
  it('simple menu → konsumsi dirinya sendiri qty 1', () => {
    const menu = { id: 7, kind: 'simple' } as Menu
    expect(resolveStockUsage(menu)).toEqual([{ menuId: 7, qty: 1 }])
  })

  it('variant menu dengan stockTargetMenuId=4 → target 4 qty 1', () => {
    const menu = {
      id: 62,
      kind: 'variant',
      variants: [{ id: 99, label: 'Paha/Bakar', stockTargetMenuId: 4 }],
    } as any as Menu
    expect(resolveStockUsage(menu, 99)).toEqual([{ menuId: 4, qty: 1 }])
  })

  it('variant dengan stockTargetMenuId=null → kosong', () => {
    const menu = {
      id: 60,
      kind: 'variant',
      variants: [{ id: 5, label: 'Teh', stockTargetMenuId: null }],
    } as any as Menu
    expect(resolveStockUsage(menu, 5)).toEqual([])
  })

  it('paket FIXED {25,1} + CHOICE "Kuah" pick 21 → set {25:1, 21:1}', () => {
    const menu = {
      id: 200,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'fixed', label: 'Empal', qty: 1, targetMenuId: 25 },
        {
          id: 2,
          kind: 'choice',
          label: 'Kuah',
          qty: 1,
          targetMenuId: null,
          choiceOptions: [],
        },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      Kuah: { targetMenuId: 21, chosenLabel: 'Rawon' },
    }
    const result = resolveStockUsage(menu, null, paketChoices)
    expect(new Set(result.map((r) => `${r.menuId}:${r.qty}`))).toEqual(
      new Set(['25:1', '21:1']),
    )
  })

  it('paket FIXED nasi {34, qty 4} nonStock tetap dikembalikan apa adanya', () => {
    const menu = {
      id: 201,
      kind: 'paket',
      paketComponents: [{ id: 1, kind: 'fixed', label: 'Nasi', qty: 4, targetMenuId: 34 }],
    } as any as Menu
    expect(resolveStockUsage(menu)).toEqual([{ menuId: 34, qty: 4 }])
  })

  it('paket CHOICE menarget varian → variantId DIABAIKAN, pakai menuId (asumsi terdokumentasi)', () => {
    // Asumsi terdokumentasi: targetVariantId/chosen.variantId diabaikan; FE hanya
    // melacak targetMenuId. Menu 60 = nonStock (Teh) → tak memberi constraint nyata
    // via stockRemaining, jadi mengabaikan variantId aman di data sekarang.
    const menu = {
      id: 202,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'choice', label: 'Pilih Minuman', qty: 1, targetMenuId: null, choiceOptions: [] },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      'Pilih Minuman': { targetMenuId: 60, variantId: 137, chosenLabel: 'Teh' },
    } as any
    expect(resolveStockUsage(menu, null, paketChoices)).toEqual([{ menuId: 60, qty: 1 }])
  })

  it('paket FIXED {25,1} + CHOICE juga resolve ke 25 → mergeUsage gabung {25:2}', () => {
    const menu = {
      id: 203,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'fixed', label: 'Empal', qty: 1, targetMenuId: 25 },
        { id: 2, kind: 'choice', label: 'Lauk', qty: 1, targetMenuId: null, choiceOptions: [] },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      Lauk: { targetMenuId: 25, chosenLabel: 'Empal' },
    }
    expect(resolveStockUsage(menu, null, paketChoices)).toEqual([{ menuId: 25, qty: 2 }])
  })

  it('paket CHOICE varian + choiceVariantSkuByLabel → pakai SKU hasil hop (bukan targetMenuId induk)', () => {
    // Paket "Pilih Ayam" → opsi target menu varian "Ayam Goreng" (id 62), sub-pilih
    // varian "Paha" (id 99). SKU stok sebenarnya = stockTargetMenuId varian = 4
    // (mis. "Paha Ayam Goreng"). Picker meresolusi hop itu dan mengoper map ini.
    const menu = {
      id: 204,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'choice', label: 'Pilih Ayam', qty: 1, targetMenuId: null, choiceOptions: [] },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      'Pilih Ayam': { targetMenuId: 62, variantId: 99, chosenLabel: 'Paha Goreng' },
    } as any
    const choiceVariantSkuByLabel = { 'Pilih Ayam': 4 }
    expect(resolveStockUsage(menu, null, paketChoices, choiceVariantSkuByLabel)).toEqual([
      { menuId: 4, qty: 1 },
    ])
  })

  it('paket CHOICE tanpa map → tetap fallback ke targetMenuId (perilaku lama)', () => {
    const menu = {
      id: 205,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'choice', label: 'Pilih Ayam', qty: 1, targetMenuId: null, choiceOptions: [] },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      'Pilih Ayam': { targetMenuId: 62, variantId: 99, chosenLabel: 'Paha Goreng' },
    } as any
    expect(resolveStockUsage(menu, null, paketChoices)).toEqual([{ menuId: 62, qty: 1 }])
  })

  it('paket FIXED {25,1} + CHOICE varian (SKU 4) → set {25:1, 4:1}', () => {
    const menu = {
      id: 206,
      kind: 'paket',
      paketComponents: [
        { id: 1, kind: 'fixed', label: 'Nasi', qty: 1, targetMenuId: 25 },
        { id: 2, kind: 'choice', label: 'Pilih Ayam', qty: 1, targetMenuId: null, choiceOptions: [] },
      ],
    } as any as Menu
    const paketChoices: CartItem['paketChoices'] = {
      'Pilih Ayam': { targetMenuId: 62, variantId: 99, chosenLabel: 'Paha Goreng' },
    } as any
    const choiceVariantSkuByLabel = { 'Pilih Ayam': 4 }
    expect(new Set(resolveStockUsage(menu, null, paketChoices, choiceVariantSkuByLabel).map((usage) => `${usage.menuId}:${usage.qty}`))).toEqual(
      new Set(['25:1', '4:1']),
    )
  })
})

describe('reservedStockByMenu', () => {
  it('menjumlah usage.qty * item.qty lintas item', () => {
    const items = [
      { qty: 3, stockUsage: [{ menuId: 21, qty: 1 }] },
      { qty: 2, stockUsage: [{ menuId: 21, qty: 1 }] },
    ] as any as CartItem[]
    expect(reservedStockByMenu(items)).toEqual({ 21: 5 })
  })

  it('usage.qty>1 dikali item.qty (4 × 2 = 8)', () => {
    const items = [{ qty: 2, stockUsage: [{ menuId: 34, qty: 4 }] }] as any as CartItem[]
    expect(reservedStockByMenu(items)).toEqual({ 34: 8 })
  })

  it('item tanpa stockUsage tidak berkontribusi', () => {
    const items = [
      { qty: 5 },
      { qty: 2, stockUsage: [{ menuId: 4, qty: 1 }] },
    ] as any as CartItem[]
    expect(reservedStockByMenu(items)).toEqual({ 4: 2 })
  })
})

describe('stockRemaining', () => {
  it('portion → currentQty - reserved', () => {
    const menu = { id: 4, stockType: 'portion', portionStock: { currentQty: 10 } } as any as Menu
    expect(stockRemaining(menu, 3)).toBe(7)
  })

  it('portion tanpa reserved → currentQty', () => {
    const menu = { id: 4, stockType: 'portion', portionStock: { currentQty: 10 } } as any as Menu
    expect(stockRemaining(menu)).toBe(10)
  })

  it('non-portion → null', () => {
    const menu = { id: 60, stockType: 'nonStock', portionStock: null } as any as Menu
    expect(stockRemaining(menu, 3)).toBeNull()
  })

  it('portion tanpa portionStock → null', () => {
    const menu = { id: 4, stockType: 'portion', portionStock: null } as any as Menu
    expect(stockRemaining(menu)).toBeNull()
  })
})

describe('isSoldOut', () => {
  it('true bila tracked dan sisa <= 0', () => {
    const menu = { id: 25, stockType: 'portion', portionStock: { currentQty: 0 } } as any as Menu
    expect(isSoldOut(menu)).toBe(true)
  })

  it('true bila reserved menghabiskan stok', () => {
    const menu = { id: 4, stockType: 'portion', portionStock: { currentQty: 2 } } as any as Menu
    expect(isSoldOut(menu, 2)).toBe(true)
  })

  it('false bila masih ada sisa', () => {
    const menu = { id: 4, stockType: 'portion', portionStock: { currentQty: 5 } } as any as Menu
    expect(isSoldOut(menu, 2)).toBe(false)
  })

  it('false bila tak di-track (null)', () => {
    const menu = { id: 60, stockType: 'nonStock', portionStock: null } as any as Menu
    expect(isSoldOut(menu)).toBe(false)
  })
})

describe('usageAtStockLimit', () => {
  const portion = (id: number, currentQty: number) =>
    ({ id, stockType: 'portion', portionStock: { currentQty } }) as any as Menu
  const nonStock = (id: number) =>
    ({ id, stockType: 'nonStock', portionStock: null }) as any as Menu

  it('true bila target porsi penuh (sisa 0)', () => {
    const menuById = (id: number) => (id === 21 ? portion(21, 4) : undefined)
    expect(usageAtStockLimit([{ menuId: 21, qty: 1 }], menuById, { 21: 4 })).toBe(true)
  })

  it('false bila masih ada ruang untuk 1 unit lagi', () => {
    const menuById = (id: number) => (id === 21 ? portion(21, 4) : undefined)
    expect(usageAtStockLimit([{ menuId: 21, qty: 1 }], menuById, { 21: 3 })).toBe(false)
  })

  it('target nonStock tidak pernah membatasi', () => {
    const menuById = (id: number) => (id === 60 ? nonStock(60) : undefined)
    expect(usageAtStockLimit([{ menuId: 60, qty: 1 }], menuById, { 60: 999 })).toBe(false)
  })

  it('paket: salah satu target penuh → limit (any-target-full)', () => {
    const menuById = (id: number) =>
      id === 25 ? portion(25, 0) : id === 21 ? portion(21, 10) : undefined
    expect(
      usageAtStockLimit([{ menuId: 25, qty: 1 }, { menuId: 21, qty: 1 }], menuById, {}),
    ).toBe(true)
  })

  it('usage undefined/kosong → false', () => {
    const menuById = () => undefined
    expect(usageAtStockLimit(undefined, menuById, {})).toBe(false)
    expect(usageAtStockLimit([], menuById, {})).toBe(false)
  })
})
