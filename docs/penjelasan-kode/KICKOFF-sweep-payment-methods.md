# 🧹 KICKOFF — Sweep gaya `components/payment-methods/`

> Dibuat 2026-06-15. Tugas sesi baru ini: **sisir gaya kode** di folder `payment-methods/` (tab-tab halaman Setting/Metode Pembayaran). MURNI readability — JANGAN ubah perilaku/fitur.
> Branch aktif: **`feat/no-negative-stock`**. Working dir: `c:\Users\ezrak\Documents\Skripsi\Skripsi-POS-Restaurant`.

---

## 0. BACA DULU (memory)
- `feedback_no_short_variable_names` — aturan inti (di bawah aku ringkas).
- `feedback_basic_only_no_complexity`, `feedback_prefer_simple_over_optimized`, `feedback_git_basic_no_worktree` (⛔ jangan commit tanpa izin Ezra).

## 1. ATURAN GAYA (yang disisir)
1. **Object literal multi-properti → WAJIB multi-baris** (1 properti per baris). Contoh:
   ```ts
   // SALAH (segaris):
   useQuery({ queryKey: ['x'], queryFn: foo, refetchOnMount: 'always' })
   // BENAR:
   useQuery({
     queryKey: ['x'],
     queryFn: foo,
     refetchOnMount: 'always',
   })
   ```
2. **Nama deskriptif** — buang singkatan (`qc`→`queryClient`, `e`→`event`, `m`→`method/menu`, `t`→`...`, `i`→`index`, `tx`→`transaction`, dll). **FIELD object/tipe juga** (bukan cuma variabel).
3. **"Lebih sederhana" (SANGAT penting)** — utamakan gampang dibaca pemula.
- Guard 1-baris `if (x) return` → di luar scope sweep ini (fokus = object multi-baris + nama).

### ⚠️ BATASAN (jangan over-do — keputusan Ezra)
- **Arrow/callback SEPELE** (find/map/filter/queryFn yang cuma `return` 1 ekspresi, mis. `.find((bank) => bank.id === id)`) → **BIARKAN inline**. Hanya callback ber-LOGIKA (if / >1 statement) yang multi-baris.
- **Destructuring** (`const { data, isLoading } = useQuery(...)`) → BUKAN object literal, biarkan.
- **Type annotation** inline (`{ id: number; name: string }`) → biarkan.

## 2. TARGET FILE (folder `frontend/src/components/payment-methods/`)
Jumlah object-segaris dari audit 2026-06-15 (`Grep '\{ \w+: [^};]+, \w+:'`):
- `ShiftWindowTab.tsx` — **5**
- `PaymentMethodsTab.tsx` — **3**
- `BanksTab.tsx` — **2**
- `RestaurantIdentityTab.tsx` — **1**
- `TaxSettingsTab.tsx` — 0 (sudah bersih; cek sekilas saja)

> Kerjakan **seluruh folder** biar konsisten 1 vertikal. Cek juga nama pendek (qc/e/m/dll) walau grep di atas cuma menghitung object.

## 3. CARA KERJA (per file)
1. `Grep '\{ \w+: [^};]+, \w+:'` di file itu → temukan object segaris (abaikan destructuring/type).
2. Baca konteks tiap match, pecah jadi multi-baris. Kalau object di dalam ternary, boleh ubah ternary → `if`-guard biar bersih (lihat contoh OpenShiftDialog yang sudah disisir).
3. Sapu nama pendek di file itu (variabel + param + field).
4. **Verifikasi WAJIB tiap file/batch** (jaring pengaman):
   ```
   cd frontend
   npx tsc -b
   npx eslint src/components/payment-methods/<file>.tsx
   npx vitest run
   ```
   (CWD Bash bisa nyangkut di `frontend/` — pakai path absolut buat Read/Grep.)
5. Object literal MENU `{ value, label }`, mutation payload, `useQuery({...})` opsi, form state — semua dipecah.

## 4. CONTOH PEMBANDING (sudah disisir, tiru gayanya)
- `components/OpenShiftDialog.tsx` — useQuery dipecah + ternary→if-guard.
- `hooks/usePaymentFlow.ts`, `components/CartPanel.tsx`, `lib/receipt.ts` — object multi-baris + nama field deskriptif.

## 5. SELESAI
- tsc 0 · eslint 0 (warning `exhaustive-deps` bawaan lama boleh) · vitest 60/60 · `npm run build` OK.
- Sebutkan file yang diubah, **JANGAN commit** — TUNGGU Ezra.
- Update audit: tandai vertikal payment-methods ✅ di handoff/memory.

## 6. KONTEKS
Ini bagian dari sweep besar "object multi-baris" pasca rules baru 2026-06-15. Vertikal POS + struk SUDAH. Urutan non-POS berikutnya (referensi): lib/services → pages → owner-dashboard → menu → stock → **payment-methods (ini)** → backend. Peta lengkap di `.remember/remember.md` (handoff 2026-06-15).
