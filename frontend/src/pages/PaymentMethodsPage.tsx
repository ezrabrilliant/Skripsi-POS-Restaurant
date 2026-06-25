// Halaman Pengaturan metode pembayaran + bank. Khusus pemilik.
// Beberapa tab dalam satu halaman. Kasir tidak membuka halaman ini, tapi tetap
// memakai daftar metodenya di jendela Pembayaran.
//
// Query DB tiap bagian (detail lengkap, termasuk CRUD tiap tab): docs/penjelasan-kode/QUERY-DATABASE.md

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CreditCard, Building2, Receipt, Clock, Store } from 'lucide-react'
import { paymentMethodService } from '@/services/paymentMethodService'
import { bankService } from '@/services/bankService'
import PaymentMethodsTab from '@/components/payment-methods/PaymentMethodsTab'
import BanksTab from '@/components/payment-methods/BanksTab'
import TaxSettingsTab from '@/components/payment-methods/TaxSettingsTab'
import ShiftWindowTab from '@/components/payment-methods/ShiftWindowTab'
import RestaurantIdentityTab from '@/components/payment-methods/RestaurantIdentityTab'
import { PageHeader } from '@/design-system/primitives'

type Tab = 'methods' | 'banks' | 'tax' | 'shift' | 'identity'

export default function PaymentMethodsPage() {
  const [tab, setTab] = useState<Tab>('methods')

  // Owner liat semua (termasuk inactive) supaya bisa reactivate.
  // [paymentMethod.service.ts list]  SELECT * FROM payment_methods ORDER BY display_order;
  //   + bank tiap metode: payment_method_banks JOIN banks
  const methodsQuery = useQuery({
    queryKey: ['paymentMethods', 'admin'],
    queryFn: () => paymentMethodService.list(true),
  })

  // [bank.service.ts list]  SELECT * FROM banks ORDER BY name ASC;
  const banksQuery = useQuery({
    queryKey: ['banks', 'admin'],
    queryFn: () => bankService.list(true),
  })

  return (
    <div className="h-full flex flex-col">
      <PageHeader
        title="Pembayaran"
        subtitle="Metode bayar, bank, pajak, shift & identitas resto"
        tabsScrollable
        tabs={{
          value: tab,
          onValueChange: (v) => setTab(v as Tab),
          items: [
            { value: 'methods', label: `Metode (${methodsQuery.data?.length ?? 0})`, icon: <CreditCard className="w-4 h-4" /> },
            { value: 'banks', label: `Bank (${banksQuery.data?.length ?? 0})`, icon: <Building2 className="w-4 h-4" /> },
            { value: 'tax', label: 'Pajak', icon: <Receipt className="w-4 h-4" /> },
            { value: 'shift', label: 'Jam Shift', icon: <Clock className="w-4 h-4" /> },
            { value: 'identity', label: 'Identitas', icon: <Store className="w-4 h-4" /> },
          ],
        }}
      />

      {/* Tab Pajak/Jam Shift/Identitas menulis ke app_settings (baris id=1); tab Metode/Bank
          = CRUD payment_methods/banks (+ junction payment_method_banks). Detail: QUERY-DATABASE.md */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === 'methods' && (
          <PaymentMethodsTab
            methods={methodsQuery.data ?? []}
            banks={banksQuery.data ?? []}
            loading={methodsQuery.isLoading || banksQuery.isLoading}
          />
        )}
        {tab === 'banks' && (
          <BanksTab banks={banksQuery.data ?? []} loading={banksQuery.isLoading} />
        )}
        {tab === 'tax' && <TaxSettingsTab />}
        {tab === 'shift' && <ShiftWindowTab />}
        {tab === 'identity' && <RestaurantIdentityTab />}
      </div>
    </div>
  )
}
