// Hitungan murni untuk daftar tunggu meja. Tidak menyentuh server/React — cuma main
// data. Memakai status meja yang SUDAH dihitung di POS (terisi / bayar-sebagian /
// digabung) untuk menentukan meja mana yang kosong.

/** Daftar nomor meja yang KOSONG: tidak terisi, tidak dibayar-sebagian, tidak digabung
 *  ke meja lain. (1..totalTables) */
export function freeTableNumbers(
  totalTables: number,
  occupied: Set<number>,
  partialPaid: Set<number>,
  mergedAway: Set<number>,
): number[] {
  const free: number[] = []
  for (let tableNumber = 1; tableNumber <= totalTables; tableNumber++) {
    if (occupied.has(tableNumber)) continue
    if (partialPaid.has(tableNumber)) continue
    if (mergedAway.has(tableNumber)) continue
    free.push(tableNumber)
  }
  return free
}

/** true kalau tidak ada satu pun meja kosong (semua penuh). */
export function areAllTablesFull(
  totalTables: number,
  occupied: Set<number>,
  partialPaid: Set<number>,
  mergedAway: Set<number>,
): boolean {
  return freeTableNumbers(totalTables, occupied, partialPaid, mergedAway).length === 0
}
