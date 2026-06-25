// ============================================================
// variant-resolver — penghitung varian & stok saat memesan
// ============================================================
//
// Kumpulan fungsi hitung-hitungan murni soal varian dan paket. File ini sengaja
// TIDAK menyentuh database sama sekali — ia cuma mengolah data yang sudah ada di
// memori, supaya gampang diuji terpisah. Saat ada pesanan masuk, bagian transaksi
// menyusun "peta menu" dari database lalu memanggil fungsi-fungsi di sini untuk
// menentukan: stok mana yang harus dikurangi, dan berapa modal (harga pokok)-nya.

// Menggabungkan beberapa potongan nama jadi satu label varian, urut sesuai urutan
// kelompoknya. Contoh: ["Dada", "Bakar"] -> "Dada / Bakar".
export function buildVariantLabel(parts: { groupOrder: number; label: string }[]): string {
  return [...parts].sort((a, b) => a.groupOrder - b.groupOrder).map((p) => p.label).join(' / ')
}

// Membuat semua kemungkinan kombinasi dari beberapa kelompok pilihan. Contoh:
// [[Dada, Paha], [Bakar, Goreng]] -> Dada/Bakar, Dada/Goreng, Paha/Bakar, Paha/Goreng.
export function cartesian<T>(groups: T[][]): T[][] {
  if (groups.length === 0) return []
  return groups.reduce<T[][]>(
    (acc, group) => acc.flatMap((combo) => group.map((item) => [...combo, item])),
    [[]],
  )
}

export interface MenuNode {
  id: number
  kind: 'simple' | 'variant' | 'paket'
  stockType: 'portion' | 'linked' | 'nonStock'
  cost?: number
  variants?: Record<number, { id: number; stockTargetMenuId: number | null; costSourceMenuId?: number | null }>
  paket?: {
    fixed: { qty: number; targetMenuId?: number | null; targetVariantId?: number | null }[]
    choices: {
      label: string
      options: { targetMenuId?: number | null; targetVariantId?: number | null; upcharge?: number }[]
    }[]
  }
}

export interface ChosenItem {
  menuId: number
  variantId?: number | null
  paketChoices?: Record<string, { targetMenuId?: number | null; variantId?: number | null }>
}

export interface StockDeduction {
  menuId: number
  qty: number
}

// Menentukan stok menu mana yang harus dikurangi untuk satu menu (beserta variannya,
// kalau ada). Mengembalikan nomor menu stoknya, atau kosong (null) kalau menu ini
// memang tidak punya stok untuk dikurangi.
function targetOf(
  graph: Record<number, MenuNode>,
  menuId: number,
  variantId?: number | null,
): number | null {
  const node = graph[menuId]
  // Menu tidak ada di peta -> tidak ada stok yang dikurangi.
  if (!node) return null
  if (node.kind === 'variant') {
    // Menu varian tapi belum dipilih variannya -> belum bisa ditentukan stoknya.
    if (variantId == null) return null
    // Mengembalikan: stok tujuan varian terpilih (atau kosong kalau tidak ada).
    return node.variants?.[variantId]?.stockTargetMenuId ?? null
  }
  // Menu biasa: kalau stoknya dihitung porsi, kurangi stok dirinya sendiri;
  // selain itu tidak ada stok yang dikurangi.
  return node.stockType === 'portion' ? node.id : null
}

// Menentukan menu mana yang harga modalnya mewakili satu menu (beserta variannya).
// Beda dengan stok: SETIAP menu punya modal, jadi menu biasa selalu memakai modal
// dirinya sendiri. Untuk varian, pakai sumber modalnya dulu, lalu stok tujuannya,
// dan kalau dua-duanya tidak ada baru pakai modal menu induknya.
function costTargetOf(
  graph: Record<number, MenuNode>,
  menuId: number,
  variantId?: number | null,
): number | null {
  const node = graph[menuId]
  // Menu tidak ada di peta -> tidak ada modal yang dihitung.
  if (!node) return null
  if (node.kind === 'variant') {
    // Varian belum dipilih -> pakai modal menu induknya.
    if (variantId == null) return menuId
    const v = node.variants?.[variantId]
    // Mengembalikan: sumber modal varian (urutan: sumber modal -> stok tujuan -> induk).
    return v?.costSourceMenuId ?? v?.stockTargetMenuId ?? menuId
  }
  // Mengembalikan: menu itu sendiri sebagai sumber modal.
  return menuId
}

// Menentukan stok apa saja (beserta jumlahnya) yang harus dikurangi untuk satu
// item pesanan. Untuk paket: kurangi stok tiap item tetapnya + stok pilihan yang
// dipilih pelanggan. Untuk menu biasa/varian: cukup stok menu/varian itu sendiri.
export function resolveStockTargets(
  graph: Record<number, MenuNode>,
  item: ChosenItem,
): StockDeduction[] {
  const node = graph[item.menuId]
  // Menu tidak ada di peta -> tidak ada stok yang dikurangi.
  if (!node) return []
  const acc: StockDeduction[] = []
  const push = (menuId: number | null, qty: number) => {
    if (menuId != null) acc.push({ menuId, qty })
  }

  if (node.kind === 'paket' && node.paket) {
    // Item tetap dalam paket (mis. Nasi, Sayur) — kurangi sesuai jumlahnya.
    for (const f of node.paket.fixed) {
      if (f.targetMenuId != null) push(targetOf(graph, f.targetMenuId, f.targetVariantId), f.qty)
    }
    // Slot pilihan — kurangi stok opsi yang dipilih pelanggan.
    for (const c of node.paket.choices) {
      const chosen = item.paketChoices?.[c.label]
      if (chosen?.targetMenuId != null) push(targetOf(graph, chosen.targetMenuId, chosen.variantId), 1)
    }
    // Mengembalikan: daftar stok yang dikurangi, sudah digabung kalau ada yang sama.
    return mergeDeductions(acc)
  }

  push(targetOf(graph, item.menuId, item.variantId), 1)
  // Mengembalikan: daftar stok yang dikurangi (untuk menu biasa/varian).
  return mergeDeductions(acc)
}

// Menentukan dari menu-menu mana saja (beserta jumlahnya) modal satu item dihitung.
// Mirip resolveStockTargets, tapi ini IKUT menghitung bagian yang tidak punya stok
// (mis. nasi/minuman) plus modal item itu sendiri. Yang memanggil tinggal menjumlahkan
// modal tiap menu dikali jumlahnya.
export function resolveCostComponents(
  graph: Record<number, MenuNode>,
  item: ChosenItem,
): StockDeduction[] {
  const node = graph[item.menuId]
  // Menu tidak ada di peta -> tidak ada modal yang dihitung.
  if (!node) return []
  const acc: StockDeduction[] = []
  const push = (menuId: number | null, qty: number) => {
    if (menuId != null) acc.push({ menuId, qty })
  }

  if (node.kind === 'paket' && node.paket) {
    // Modal item tetap dalam paket, sesuai jumlahnya.
    for (const f of node.paket.fixed) {
      if (f.targetMenuId != null) push(costTargetOf(graph, f.targetMenuId, f.targetVariantId), f.qty)
    }
    // Modal opsi yang dipilih pelanggan di tiap slot.
    for (const c of node.paket.choices) {
      const chosen = item.paketChoices?.[c.label]
      if (chosen?.targetMenuId != null) push(costTargetOf(graph, chosen.targetMenuId, chosen.variantId), 1)
    }
    // Mengembalikan: daftar penyusun modal, sudah digabung kalau ada yang sama.
    return mergeDeductions(acc)
  }

  push(costTargetOf(graph, item.menuId, item.variantId), 1)
  // Mengembalikan: daftar penyusun modal (untuk menu biasa/varian).
  return mergeDeductions(acc)
}

// Menggabungkan baris-baris yang menunjuk menu yang sama menjadi satu, dengan
// jumlahnya dijumlahkan. Contoh: dua kali "menu 5 qty 1" -> jadi "menu 5 qty 2".
function mergeDeductions(d: StockDeduction[]): StockDeduction[] {
  const m = new Map<number, number>()
  for (const x of d) m.set(x.menuId, (m.get(x.menuId) ?? 0) + x.qty)
  // Mengembalikan: daftar tanpa menu kembar (tiap menu cuma sekali, jumlah ditotal).
  return [...m].map(([menuId, qty]) => ({ menuId, qty }))
}

// Menjumlahkan tambahan harga (upcharge) dari opsi-opsi paket yang dipilih — mis.
// pilih minuman "Jumbo" menambah Rp 3.000. Opsi dicocokkan tepat (menu + varian);
// kalau tidak ketemu, dicocokkan dari menunya saja. Yang memanggil menambahkan
// hasilnya ke harga satuan paket.
export function resolvePaketUpcharge(
  graph: Record<number, MenuNode>,
  item: ChosenItem,
): number {
  const node = graph[item.menuId]
  // Bukan paket -> tidak ada tambahan harga.
  if (!node || node.kind !== 'paket' || !node.paket) return 0
  let sum = 0
  for (const c of node.paket.choices) {
    const chosen = item.paketChoices?.[c.label]
    if (chosen?.targetMenuId == null) continue
    const exact = c.options.find(
      (o) =>
        (o.targetMenuId ?? null) === (chosen.targetMenuId ?? null) &&
        (o.targetVariantId ?? null) === (chosen.variantId ?? null),
    )
    const opt =
      exact ?? c.options.find((o) => (o.targetMenuId ?? null) === (chosen.targetMenuId ?? null))
    if (opt?.upcharge) sum += opt.upcharge
  }
  // Mengembalikan: total tambahan harga dari semua opsi paket yang dipilih.
  return sum
}
