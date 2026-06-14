import { beforeEach, describe, expect, it } from 'vitest'
import { useCartStore, cartLineSignature } from './cartStore'
import type { CartItem } from '@/types'

function resetCart() {
  useCartStore.setState({ items: [], orderType: 'dineIn', tableNumber: null })
}

beforeEach(resetCart)

const add = useCartStore.getState().addItem
const items = () => useCartStore.getState().items

// Paket C selections (Kuah: Rawon, Minuman: Teh Manis varian 137 dari menu 60)
const paketCTehManis: NonNullable<CartItem['paketChoices']> = {
  Kuah: { targetMenuId: 21, chosenLabel: 'Rawon' },
  Minuman: { targetMenuId: 60, variantId: 137, chosenLabel: 'Teh Manis' },
}

const paketCAirMineral: NonNullable<CartItem['paketChoices']> = {
  Kuah: { targetMenuId: 21, chosenLabel: 'Rawon' },
  Minuman: { targetMenuId: 90, chosenLabel: 'Air Mineral' },
}

describe('addItem merge by signature', () => {
  it('merges identical Paket C added twice into one row qty 2', () => {
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis })
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis })
    expect(items().length).toBe(1)
    expect(items()[0]!.qty).toBe(2)
    expect(items()[0]!.subtotal).toBe(60000)
  })

  it('keeps Paket C variants (Teh Manis vs Air Mineral) as two rows', () => {
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis })
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCAirMineral })
    expect(items().length).toBe(2)
  })

  it('merges the same simple menu added twice (existing behavior)', () => {
    add({ menuId: 7, menuName: 'Es Teh', price: 5000 })
    add({ menuId: 7, menuName: 'Es Teh', price: 5000 })
    expect(items().length).toBe(1)
    expect(items()[0]!.qty).toBe(2)
  })

  it('keeps two simple same-menu items with different notes as two rows', () => {
    add({ menuId: 7, menuName: 'Es Teh', price: 5000, notes: 'less sugar' })
    add({ menuId: 7, menuName: 'Es Teh', price: 5000, notes: 'no ice' })
    expect(items().length).toBe(2)
  })

  it('stores stockUsage and preserves it across a merge (qty increments)', () => {
    const stockUsage = [{ menuId: 60, qty: 1 }]
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis, stockUsage })
    expect(items()[0]!.stockUsage).toEqual(stockUsage)

    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis, stockUsage })
    expect(items().length).toBe(1)
    expect(items()[0]!.qty).toBe(2)
    expect(items()[0]!.stockUsage).toEqual(stockUsage)
  })

  it('merges paketChoices regardless of slot-key insertion order', () => {
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: paketCTehManis })
    // same choices, different insertion order of slot keys
    const reordered: NonNullable<CartItem['paketChoices']> = {
      Minuman: { targetMenuId: 60, variantId: 137, chosenLabel: 'Teh Manis' },
      Kuah: { targetMenuId: 21, chosenLabel: 'Rawon' },
    }
    add({ menuId: 5, menuName: 'Paket C', price: 30000, paketChoices: reordered })
    expect(items().length).toBe(1)
    expect(items()[0]!.qty).toBe(2)
  })
})

describe('cartLineSignature', () => {
  it('is order-independent over paket slot keys', () => {
    const a = cartLineSignature({
      menuId: 5,
      variantId: null,
      paketChoices: paketCTehManis,
      preferences: null,
      notes: '',
      subOptionsSelected: null,
    })
    const b = cartLineSignature({
      menuId: 5,
      variantId: null,
      paketChoices: {
        Minuman: { targetMenuId: 60, variantId: 137, chosenLabel: 'Teh Manis' },
        Kuah: { targetMenuId: 21, chosenLabel: 'Rawon' },
      },
      preferences: null,
      notes: '',
      subOptionsSelected: null,
    })
    expect(a).toBe(b)
  })

  it('differs when a paket slot choice differs', () => {
    const a = cartLineSignature({
      menuId: 5,
      variantId: null,
      paketChoices: paketCTehManis,
      preferences: null,
      notes: '',
      subOptionsSelected: null,
    })
    const b = cartLineSignature({
      menuId: 5,
      variantId: null,
      paketChoices: paketCAirMineral,
      preferences: null,
      notes: '',
      subOptionsSelected: null,
    })
    expect(a).not.toBe(b)
  })

  it('treats missing variantId/notes as null/empty (simple item)', () => {
    const a = cartLineSignature({ menuId: 7 } as CartItem)
    const b = cartLineSignature({
      menuId: 7,
      variantId: null,
      paketChoices: null,
      preferences: null,
      notes: '',
      subOptionsSelected: null,
    })
    expect(a).toBe(b)
  })
})
