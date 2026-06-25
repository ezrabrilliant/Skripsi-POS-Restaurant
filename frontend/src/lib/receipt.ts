// Pembuat struk PDF (nota kecil 58mm, hitam-putih). Dibuat langsung di browser kasir,
// jadi bisa langsung disimpan/dicetak dari perangkat. Bagian atas memakai identitas
// toko (dari pengaturan); isinya: item, subtotal, diskon, PB1, total, cara bayar, kembalian.
//
// PB1 (pajak) bisa dua cara:
//   - Dibebankan ke pelanggan → muncul baris "PB1 X%".
//   - Ditanggung toko         → tanpa baris PB1, hanya catatan "Harga sudah termasuk PB1".

import { jsPDF } from 'jspdf'
import type { Transaction } from '@/types'
import type { PublicIdentity } from '@/services/settingsService'

const WIDTH_MM = 58
const MARGIN_MM = 3
const LINE_H = 3.6 // mm per baris
const FONT_PT = 8
const CHARS = 30 // perkiraan karakter per baris (courier 8pt di ~52mm)

// Satu baris struk. Field `type` menentukan bentuk barisnya:
//   - 'center' : teks di tengah (mis. nama resto). bold = tampil lebih besar + tebal.
//   - 'left'   : teks rata kiri (mis. info meja, baris lanjutan nama item).
//   - 'lr'     : label di kiri + nilai di kanan (mis. "Subtotal ... 40.000"). bold = ditonjolkan.
//   - 'sep'    : garis pemisah; char diulang selebar struk ('-', '.', atau '=').
export type Row =
  | { type: 'center'; text: string; bold?: boolean }
  | { type: 'left'; text: string }
  | { type: 'lr'; label: string; value: string; bold?: boolean }
  | { type: 'sep'; char: '-' | '.' | '=' }

// Format angka ke ribuan gaya Indonesia (mis. 40000 -> "40.000").
function money(value: number): string {
  return Math.round(value).toLocaleString('id-ID')
}

// Format tanggal+jam jadi "dd/mm/yy HH:MM" (mis. "14/06/26 20:49").
function fmtDateTime(iso: string): string {
  const date = new Date(iso)
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(2)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Word-wrap sederhana ke lebar max karakter (potong kata yang lebih panjang dari max). */
function wrap(text: string, max: number): string[] {
  if (text.length <= max) {
    return [text]
  }
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    if ((line ? line + ' ' + word : word).length > max) {
      if (line) {
        lines.push(line)
      }
      line = word.length > max ? word.slice(0, max) : word
    } else {
      line = line ? line + ' ' + word : word
    }
  }
  if (line) {
    lines.push(line)
  }
  return lines
}

export interface ReceiptOptions {
  identity: PublicIdentity | null
  /** persen tarif PB1, untuk label "PB1 10%". Default 10. */
  taxRate?: number
  /** resolusi label metode bayar dari code (mis. cash -> Tunai). Default: code apa adanya. */
  paymentLabel?: (method: string) => string
}

/** Susun daftar baris struk (fungsi murni — tidak menyentuh apa pun di luar). Untuk
 *  pesanan gabungan, item & subtotal semua pesanan dijumlahkan jadi satu struk. */
export function buildReceiptRows(tx: Transaction, opts: ReceiptOptions): Row[] {
  const identity = opts.identity
  const labelOf = opts.paymentLabel ?? ((method) => method)
  const rows: Row[] = []

  // Gabungkan item pesanan induk + semua pesanan yang digabung ke sini, supaya baris
  // Subtotal di struk cocok dengan TOTAL (yang sudah dijumlah di server).
  const sources = tx.mergedSources ?? []
  const allItems = [...tx.items, ...sources.flatMap((source) => source.items)]
  const aggregateSubtotal = tx.subtotal + sources.reduce((sum, source) => sum + source.subtotal, 0)
  // Nomor meja anak yang digabung (unik, buang yang null/takeaway) untuk label "Meja 5 + 7, 8".
  const mergedTableNumbers = [
    ...new Set(
      sources
        .map((source) => source.tableNumber)
        .filter((tableNumber): tableNumber is number => tableNumber != null),
    ),
  ]

  // --- Header (identitas resto) ---
  if (identity?.restaurantName) {
    rows.push({ 
      type: 'center', 
      text: identity.restaurantName, 
      bold: true 
    })
  }
  if (identity?.restaurantAddress) {
    wrap(identity.restaurantAddress, CHARS).forEach((line) => {
      rows.push({ 
        type: 'center', 
        text: line,
        bold: true
      })
    })
  }
  if (identity?.restaurantPhone) {
    rows.push({ 
      type: 'center', 
      text: identity.restaurantPhone, 
      bold: true
    })
  }
  if (identity?.openingHours) {
    rows.push({ 
      type: 'center', 
      text: `Buka ${identity.openingHours}` 
    })
  }
  rows.push({ 
    type: 'sep', char: '=' })

  // --- Meta transaksi ---
  rows.push({
    type: 'lr',
    label: `No #${tx.id}`,
    value: fmtDateTime(tx.paidAt ?? tx.createdAt),
  })
  rows.push({ 
    type: 'left', 
    text: `Kasir: ${tx.shiftCashierName || tx.createdByName}` })
  // Dine-in: "Meja {induk}" + (kalau gabungan dari meja lain) " + {nomor meja anak}".
  // Takeaway: cukup "Takeaway".
  const tableLabel =
    tx.orderType === 'dineIn'
      ? `Meja ${tx.tableNumber ?? '—'}${mergedTableNumbers.length > 0 ? ' + ' + mergedTableNumbers.join(', ') : ''} · Dine-in`
      : 'Takeaway'
  rows.push({ 
    type: 'left', 
    text: tableLabel 
  })
  if (sources.length > 0) {
    rows.push({ 
      type: 'left', 
      text: `Gabungan ${sources.length + 1} pesanan` 
    })
  }
  rows.push({ 
    type: 'sep', char: '-' })

  // --- Item (parent + anak) ---
  for (const item of allItems) {
    const amount = money(item.subtotal)
    const headLines = wrap(`${item.qty}x ${item.menuName}`, CHARS - amount.length - 1)
    headLines.forEach((line, index) => {
      // Baris pertama: nama + harga (kanan). Baris lanjutan (nama kepanjangan): rata kiri saja.
      if (index === 0) {
        rows.push({ 
          type: 'lr', 
          label: line, 
          value: amount 
        })
      } else {
        rows.push({ 
          type: 'left', 
          text: line 
        })
      }
    })
    const detail: string[] = []
    if (item.variantLabel) {
      detail.push(item.variantLabel)
    }
    if (item.subOptionsSelected) {
      detail.push(...Object.values(item.subOptionsSelected))
    }
    if (detail.length > 0) {
      wrap('  ' + detail.join(' · '), CHARS).forEach((line) => {
        rows.push({ 
          type: 'left', 
          text: line 
        })
      })
    }
    if (item.notes) {
      wrap(`  (${item.notes})`, CHARS).forEach((line) => {
        rows.push({ 
          type: 'left', 
          text: line 
        })
      })
    }
  }
  rows.push({ 
    type: 'sep', 
    char: '-' 
  })

  // --- Totals ---
  rows.push({ 
    type: 'lr', label: 'Subtotal', value: money(aggregateSubtotal) })
  if (tx.discountAmount > 0) {
    rows.push({ 
      type: 'lr', 
      label: 'Diskon', 
      value: `-${money(tx.discountAmount)}` 
    })
  }
  if (tx.taxAmount > 0) {
    rows.push({ 
      type: 'lr', 
      label: `PB1 ${opts.taxRate ?? 10}%`, value: money(tx.taxAmount) })
  }
  rows.push({ 
    type: 'sep', 
    char: '-' 
  })
  rows.push({ 
    type: 'lr', label: 'TOTAL', 
    value: money(tx.total), 
    bold: true 
  })

  // --- Pembayaran (detail per slice) ---
  if (tx.total === 0 && tx.payments.length === 0) {
    // Tagihan gratis (mis. diskon penuh): ditutup tanpa baris pembayaran - tak ada uang masuk.
    rows.push({ 
      type: 'lr', 
      label: 'Pembayaran', 
      value: 'GRATIS', 
      bold: true 
    })
  } else {
    // Tiap pembayaran tampil terpisah: metode + nominal (porsi tagihan). Untuk tunai dengan
    // uang diterima tersimpan -> tampilkan "Diterima" + "Kembali" per pembayaran. cashReceived
    // = null (non-tunai / data lama sebelum kolom ada) -> tanpa baris kembalian.
    const multiplePayments = tx.payments.length > 1
    let totalChange = 0
    tx.payments.forEach((payment, index) => {
      const methodLabel = labelOf(payment.method) + (payment.bank ? ` (${payment.bank})` : '')
      const prefix = multiplePayments ? `#${index + 1} ` : ''
      rows.push({ 
        type: 'lr', label: prefix + methodLabel, value: money(payment.amount) })
      if (payment.cashReceived != null) {
        const change = payment.cashReceived - payment.amount
        if (change > 0) {
          rows.push({ 
            type: 'lr', 
            label: '  Diterima', 
            value: money(payment.cashReceived) 
          })
          rows.push({ 
            type: 'lr', label: '  Kembali', 
            value: money(change), 
            bold: true 
          })
          totalChange += change
          rows.push({ 
            type: 'sep', 
            char: '.' 
          })
        }
      }
    })
    // Ringkasan total kembalian hanya kalau ada >1 pembayaran (untuk 1 pembayaran sudah jelas).
    if (multiplePayments && totalChange > 0) {
      rows.push({ 
        type: 'lr', 
        label: 'Total Kembali', 
        value: money(totalChange), 
        bold: true 
      })
    }
  }
  rows.push({ 
    type: 'sep', char: '=' })

  // --- Footer ---
  if (tx.taxBorneAmount > 0) {
    rows.push({ 
      type: 'center', 
      text: 'Harga sudah termasuk PB1' 
    })
  }
  rows.push({ 
    type: 'center', 
    text: '~ Terima kasih ~' 
  })
  rows.push({ 
    type: 'center', 
    text: 'Simpan sebagai bukti bayar' 
  })

  return rows
}

/** Bangun + unduh struk PDF untuk transaksi yang sudah dibayar. */
export function generateReceiptPdf(tx: Transaction, opts: ReceiptOptions): void {
  const rows = buildReceiptRows(tx, opts)

  // --- Render ---
  const height = MARGIN_MM * 2 + rows.length * LINE_H
  const doc = new jsPDF({ unit: 'mm', format: [WIDTH_MM, height] })
  doc.setFont('courier', 'normal')
  doc.setFontSize(FONT_PT)

  const left = MARGIN_MM
  const right = WIDTH_MM - MARGIN_MM
  const center = WIDTH_MM / 2
  let cursorY = MARGIN_MM + LINE_H

  for (const row of rows) {
    if (row.type === 'sep') {
      doc.setFont('courier', 'normal')
      doc.setFontSize(FONT_PT)
      doc.text(row.char.repeat(CHARS), left, cursorY)
    } else if (row.type === 'center') {
      // Nama resto (center + bold pertama) tampil lebih besar.
      const isBig = row.bold
      doc.setFont('courier', row.bold ? 'bold' : 'normal')
      doc.setFontSize(isBig ? FONT_PT + 2 : FONT_PT)
      doc.text(row.text, center, cursorY, { align: 'center' })
      doc.setFontSize(FONT_PT)
    } else if (row.type === 'left') {
      doc.setFont('courier', 'normal')
      doc.setFontSize(FONT_PT)
      doc.text(row.text, left, cursorY)
    } else {
      // lr: TOTAL & Kembali (row.bold) ditonjolkan — lebih besar + bold.
      const emphasize = row.bold
      doc.setFont('courier', emphasize ? 'bold' : 'normal')
      doc.setFontSize(emphasize ? FONT_PT + 1 : FONT_PT)
      doc.text(row.label, left, cursorY)
      doc.text(row.value, right, cursorY, { align: 'right' })
      doc.setFontSize(FONT_PT)
    }
    cursorY += LINE_H
  }

  const date = new Date(tx.paidAt ?? tx.createdAt)
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  doc.save(`struk-${tx.id}-${stamp}.pdf`)
}
