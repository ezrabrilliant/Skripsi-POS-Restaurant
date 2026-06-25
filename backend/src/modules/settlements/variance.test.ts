import { describe, it, expect } from 'vitest';
import { methodExpected, methodVariance, applyCountsUpdate } from './variance';

describe('settlement variance (REV cash reconciliation)', () => {
  it('cash: expected = system penjualan + modal awal', () => {
    expect(methodExpected('cash', 50000, 120000)).toBe(170000);
  });

  it('cash: variance = fisik − (system + modal)', () => {
    // fisik laci 170000, sales 50000, modal 120000 → cocok
    expect(methodVariance('cash', 170000, 50000, 120000)).toBe(0);
    // fisik kurang 10000
    expect(methodVariance('cash', 160000, 50000, 120000)).toBe(-10000);
  });

  it('non-cash: modal awal diabaikan (expected = system)', () => {
    expect(methodExpected('qris', 80000, 120000)).toBe(80000);
    expect(methodVariance('qris', 80000, 80000, 120000)).toBe(0);
    expect(methodVariance('edc', 75000, 80000, 120000)).toBe(-5000);
  });

  it('cash tanpa modal (openingCashTotal=0) = perilaku lama', () => {
    expect(methodVariance('cash', 50000, 50000, 0)).toBe(0);
  });
});

describe('applyCountsUpdate (owner edit setoran)', () => {
  const existing = [
    { paymentMethodCode: 'cash', counted: 170000, system: 50000 },
    { paymentMethodCode: 'qris', counted: 80000, system: 80000 },
  ];

  it('mengubah counted untuk metode yang ada, system tidak disentuh', () => {
    const result = applyCountsUpdate(existing, { cash: 160000, qris: 80000 });
    expect(result).toEqual([
      { paymentMethodCode: 'cash', counted: 160000, system: 50000 },
      { paymentMethodCode: 'qris', counted: 80000, system: 80000 },
    ]);
  });

  it('metode yang tidak disebut mempertahankan counted lama', () => {
    const result = applyCountsUpdate(existing, { cash: 200000 });
    expect(result.find((r) => r.paymentMethodCode === 'qris')?.counted).toBe(80000);
  });

  it('code yang tidak ada di setoran diabaikan (tidak nambah baris)', () => {
    const result = applyCountsUpdate(existing, { cash: 170000, edc: 999000 });
    expect(result).toHaveLength(2);
    expect(result.some((r) => r.paymentMethodCode === 'edc')).toBe(false);
  });
});
