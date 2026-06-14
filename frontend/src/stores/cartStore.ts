// REV 2.3 cart store. Drop: isForceOrder, transactionId (POSPage handles per-session),
// loadTransaction (per-session, tidak persist). Tambah: subOptionsSelected per CartItem,
// orderType, tableNumber jadi nullable (null kalau takeaway).
//
// REV 2.10: CartItem carry variantId/variantLabel + paketChoices + preferences.
// addItem accept richer payload (variantId/variantLabel/paketChoices/preferences/
// unitPrice). unitPrice override menu.price supaya subtotal pakai harga varian.
//
// REV stok: addItem simpan stockUsage (konsumsi stok per unit, hasil resolve).
// Merge item HANYA kalau signature penuh identik (menuId + variantId + paketChoices
// deep-equal order-independent + preferences + notes + subOptionsSelected). Jadi
// Paket C {Rawon, Teh} 2x → 1 row qty 2; tapi {Rawon, Teh} vs {Rawon, Air} → 2 row.
// stockUsage TIDAK ikut signature (turunan dari selection → redundan).
//
// CATATAN HYDRATION: Zustand persist hydrate state lama dari localStorage via
// Object.assign - kalau key di store baru bentrok dengan persisted value lama
// (mis. fungsi vs number), value lama akan override. Untuk hindari ini:
//   1. Computed helpers (subtotal, itemCount) DIEKSPOR sebagai standalone util,
//      bukan property di state. Komponen pakai `cartSubtotal(useCartStore())`.
//   2. Store name di-bump ke `pos-cart-v2` supaya cache REV 2 (yang punya field
//      subtotal/total/transactionId) tidak di-hydrate ke shape baru.

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartItem, OrderType } from '@/types'
import { generateId } from '@/lib/utils'

/** REV 2.10: opsi tambahan saat addItem - varian/paket/preference + unitPrice override. */
interface AddItemOptions {
  variantId?: number | null
  variantLabel?: string | null
  paketChoices?: CartItem['paketChoices']
  preferences?: CartItem['preferences']
  /** Harga per unit (varian). Kalau undefined, pakai menu.price. */
  unitPrice?: number
  notes?: string
  qty?: number
  /** REV stok: konsumsi stok per unit, hasil resolve saat ditambahkan. */
  stockUsage?: CartItem['stockUsage']
}

interface AddItemInput extends AddItemOptions {
  menuId: number
  menuName: string
  price: number
  subOptionsSelected?: Record<string, string> | null
}

// CartState = "bentuk" isi store: data apa saja yang disimpan + fungsi apa saja
// yang bisa dipakai untuk mengubahnya.
interface CartState {
  // ---- Data ----
  items: CartItem[]
  orderType: OrderType
  tableNumber: number | null

  // ---- Fungsi: tambah item ----
  addItem: (input: AddItemInput) => void

  // ---- Fungsi: ubah item tertentu (berdasarkan id) ----
  updateQty: (id: string, qty: number) => void
  updateNotes: (id: string, notes: string) => void
  removeItem: (id: string) => void

  // ---- Fungsi: data order (tipe order + meja) ----
  setOrderType: (type: OrderType) => void
  setTableNumber: (tableNumber: number | null) => void

  // ---- Fungsi: reset ----
  clearCart: () => void
  /// REV 2.4: hanya kosongkan items, tableNumber + orderType dipertahankan.
  /// Dipakai POSPage saat user pindah meja - clear residue input tanpa reset
  /// pilihan meja yang baru saja di-set user.
  clearItems: () => void
}

// Bikin 1 objek CartItem baru dari input addItem: isi field default + hitung subtotal awal.
function makeCartItem(input: AddItemInput): CartItem {
  const qty = input.qty ?? 1
  // REV 2.10: unitPrice override (varian) > price (menu base).
  const unitPrice = input.unitPrice ?? input.price
  return {
    id: generateId(),
    menuId: input.menuId,
    menuName: input.menuName,
    price: unitPrice,
    qty,
    notes: input.notes ?? '',
    subOptionsSelected: input.subOptionsSelected ?? null,
    variantId: input.variantId ?? null,
    variantLabel: input.variantLabel ?? null,
    paketChoices: input.paketChoices ?? null,
    preferences: input.preferences ?? null,
    stockUsage: input.stockUsage,
    subtotal: unitPrice * qty,
  }
}

// Hitung ulang subtotal 1 item setelah qty-nya berubah (harga per unit × qty baru).
function recomputeSubtotal(item: CartItem, qty: number): CartItem {
  return { ...item, qty, subtotal: item.price * qty }
}

type CartLineSignatureInput = {
  menuId: number
  variantId?: CartItem['variantId']
  paketChoices?: CartItem['paketChoices']
  preferences?: CartItem['preferences']
  notes?: CartItem['notes']
  subOptionsSelected?: CartItem['subOptionsSelected']
}

/// Kanonik signature untuk 1 line cart. 2 item di-merge HANYA kalau signature-nya
/// sama persis: menuId + variantId + paketChoices (deep, order-independent atas slot
/// key) + preferences + notes + subOptionsSelected. stockUsage TIDAK ikut (turunan
/// dari selection → redundan). Object dirakit eksplisit dengan key terurut supaya
/// JSON.stringify deterministik (urutan insert tidak mempengaruhi hasil).
export function cartLineSignature(item: CartLineSignatureInput): string {
  const paket = item.paketChoices ?? null
  const paketCanonical = paket
    ? Object.keys(paket)
        .sort()
        .map((slot) => {
          const choice = paket[slot]!
          return {
            slot,
            targetMenuId: choice.targetMenuId,
            variantId: choice.variantId ?? null,
            chosenLabel: choice.chosenLabel,
          }
        })
    : null
  return JSON.stringify({
    menuId: item.menuId,
    variantId: item.variantId ?? null,
    paketChoices: paketCanonical,
    preferences: item.preferences ?? null,
    notes: item.notes ?? '',
    subOptionsSelected: item.subOptionsSelected ?? null,
  })
}

// ============================================================
// useCartStore = store keranjang yang dipakai bareng se-aplikasi.
//
// Susunannya (bawaan Zustand, tidak bisa diubah):
//   create<CartState>()( persist( (set, get) => ({ ...isi store... }), { ...setelan... } ) )
//     - create  : bikin store-nya.
//     - persist : bungkus biar isi store otomatis ke-save ke localStorage browser
//                 (keranjang tidak hilang saat halaman di-refresh).
//     - (set, get) => ({...}) : definisi isi store.
//         set(...) = UBAH data (komponen yang baca otomatis ikut ter-update).
//         get()    = BACA data terkini.
// ============================================================
export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      // ---- Data awal ----
      items: [],
      orderType: 'dineIn',
      tableNumber: null,

      // Tambah item ke keranjang.
      // Kalau item dengan pilihan SAMA PERSIS sudah ada (signature sama), qty-nya
      // digabung ke baris itu. Kalau belum ada, bikin baris baru di akhir.
      addItem: (input) => {
        const items = get().items
        const signature = cartLineSignature(input)
        const index = items.findIndex((item) => cartLineSignature(item) === signature)

        if (index >= 0) {
          // Sudah ada: tambahkan qty ke baris yang cocok.
          const existing = items[index]!
          const addedQty = input.qty ?? 1
          const updatedItem = recomputeSubtotal(existing, existing.qty + addedQty)

          const updatedItems = items.map((item, position) => {
            if (position === index) {
              return updatedItem
            }
            return item
          })
          set({ items: updatedItems })
        } else {
          // Belum ada: bikin baris baru.
          set({ items: [...items, makeCartItem(input)] })
        }
      },

      // Ubah jumlah (qty) 1 item. Kalau qty jadi 0 atau kurang, item-nya dihapus.
      updateQty: (id, qty) => {
        if (qty <= 0) {
          const remainingItems = get().items.filter((item) => item.id !== id)
          set({ items: remainingItems })
          return
        }

        const updatedItems = get().items.map((item) => {
          if (item.id === id) {
            return recomputeSubtotal(item, qty)
          }
          return item
        })
        set({ items: updatedItems })
      },

      // Ubah catatan (notes) 1 item.
      updateNotes: (id, notes) => {
        const updatedItems = get().items.map((item) => {
          if (item.id === id) {
            return { ...item, notes }
          }
          return item
        })
        set({ items: updatedItems })
      },

      // Hapus 1 item dari keranjang berdasarkan id-nya.
      removeItem: (id) => {
        const remainingItems = get().items.filter((item) => item.id !== id)
        set({ items: remainingItems })
      },

      // Ganti tipe order (dineIn / takeaway).
      // Kalau pindah ke takeaway, nomor meja dikosongkan (takeaway tidak pakai meja).
      setOrderType: (type) => {
        let nextTableNumber = get().tableNumber
        if (type === 'takeaway') {
          nextTableNumber = null
        }
        set({ orderType: type, tableNumber: nextTableNumber })
      },

      // Set nomor meja (untuk dineIn).
      setTableNumber: (tableNumber) => {
        set({ tableNumber })
      },

      // Kosongkan keranjang TOTAL: item + tipe order + meja balik ke awal.
      clearCart: () => {
        set({ items: [], orderType: 'dineIn', tableNumber: null })
      },

      // Kosongkan item-nya saja; tipe order + meja DIPERTAHANKAN.
      clearItems: () => {
        set({ items: [] })
      },
    }),

    // Setelan persist (penyimpanan ke browser).
    {
      name: 'pos-cart-v2', // nama "laci" penyimpanan di localStorage
      // partialize = pilih BAGIAN yang di-save. Cukup datanya; fungsi tidak perlu disimpan.
      partialize: (state) => ({
        items: state.items,
        orderType: state.orderType,
        tableNumber: state.tableNumber,
      }),
    },
  ),
)

// ============================================================
// Computed selectors (extracted as standalone util - TIDAK di state karena
// hydration persist bisa override function dengan value lama)
// ============================================================

// Total harga semua item di keranjang.
export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.subtotal, 0)
}

// Total banyaknya item (jumlah semua qty) di keranjang.
export function cartItemCount(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.qty, 0)
}
