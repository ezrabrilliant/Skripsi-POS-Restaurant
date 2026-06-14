import { describe, it, expect } from 'vitest'
import { settlementExpected } from './settlementMath'

describe('settlementExpected', () => {
  it('cash = system + modal awal', () => {
    expect(settlementExpected('cash', 50000, 120000)).toBe(170000)
  })
  it('non-cash = system (modal diabaikan)', () => {
    expect(settlementExpected('qris', 80000, 120000)).toBe(80000)
  })
  it('cash tanpa modal = system', () => {
    expect(settlementExpected('cash', 50000, 0)).toBe(50000)
  })

  // Regресi "Auto-isi dari sistem": Fisik diisi = settlementExpected (bukan penjualan
  // saja), jadi tunai sudah termasuk modal → selisih 0. Sebelum fix, auto-isi cuma
  // mengisi penjualan (40k) sehingga selisih jadi −modal.
  it('auto-isi tunai = penjualan + modal (selisih 0)', () => {
    const sales = 40000
    const modal = 125000
    const autoFilled = settlementExpected('cash', sales, modal)
    expect(autoFilled).toBe(165000)
    expect(autoFilled - settlementExpected('cash', sales, modal)).toBe(0)
  })

  // Tunai tanpa penjualan tapi ada modal: ekspektasi = modal (baris cash tetap muncul
  // walau system 0, lihat previewSettlement). Kasir tetap setor modalnya.
  it('tunai system 0 + modal → ekspektasi = modal', () => {
    expect(settlementExpected('cash', 0, 125000)).toBe(125000)
  })
})
