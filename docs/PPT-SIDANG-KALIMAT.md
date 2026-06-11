# Defense Slides — Copy-Paste Text (English)

> Source of truth: thesis PDF (`Skripsi C14220315 ... _2.pdf`) + the running program.
> Style follows the sample deck: big title on the left, short bullets on the right, ~13 slides.

---

## Slide 1 — Cover
- UNDERGRADUATE THESIS
- **Point of Sales (POS) System Development for Restaurant X**
- Ezra Brilliant Konterliem — NRP: C14220315
- Business Information System Program — Informatics Study Program
- Petra Christian University · 2026

## Slide 2 — Problem Background
- Orders, cash, and stock are still recorded **manually in a single notebook** (mixed together) → prone to miswriting and double entries.
- **Portion stock is often left unrecorded** → menus run out during operating hours → owner sends emergency stock by instant courier (extra cost).
- **End-of-day reconciliation is hard**: cash, EDC slips, and QRIS mutations are mixed → mismatches are hard to detect.
- Splitting bills (*split bill*) is troublesome because transactions are not separated.

## Slide 3 — Statement of the Problems
1. Can a web-based POS system **speed up the transaction process** compared to before the system?
2. Can the system **speed up revenue reconciliation** and **reduce the mismatch** between sales records and bank mutations?
3. Can a **daily stock management + stock opname** feature **minimize mismatches** compared to manual recording?

## Slide 4 — Features for Owner
- Manage menu catalog (variants, packages, sub-options, prices)
- Manage **cost/COGS per menu** + its change history
- Dashboard & **daily profit report** (Revenue − COGS = Gross Profit)
- Revenue recap **per method & per bank**
- Monthly operational bills (electricity, water, cleaning, parking, rent)
- Configure payment methods, banks, PB1 tax, **shift hours**, restaurant identity
- Manage users & access rights
- Review cashier settlements

## Slide 5 — Features for Cashier
- Open register (input opening cash) & close register
- Input **dine-in (pick table) & takeaway** orders
- Add/edit/delete items while the order is still open
- **Payment**: cash, QRIS, EDC, transfer (pick bank), **split-tender**, manual discount, automatic PB1, **PDF receipt**
- Merge & unmerge bills across tables, void
- **End-of-day settlement**: recap per method/bank + automatic variance
- Manage portion stock (restock, opname, mark out-of-stock)

## Slide 6 — Features for Waiter
- Input dine-in & takeaway orders into the POS
- Add orders, item notes, edit/delete before payment
- **Pay button is not available** (separation of cash-handling duties)
- View table status (9-table grid)
- Manage portion stock: view, morning restock, emergency stock-in, opname, mark out-of-stock

## Slide 7 — Key Features
- **Business-day-based shift management** + owner-configurable shift hours
- **Automatic portion-stock deduction** on every transaction + low-stock reminders
- **Reconciliation per method & per bank** for mismatch detection
- Split-tender, merge/split bill across tables
- **COGS per menu** → automatic gross profit
- Mobile-first / PWA (cashier & waiter use their phones)

## Slide 8 — Functional Testing (UAT)
- Tested directly on the production system **monosuko.my.id** by 3 roles (Owner, Cashier, Waiter)
- **73 test cases → all Passed = 100%**
- 12 test groups: authentication, shift, order input, payment & receipt, merge/void, stock, settlement, menu master & COGS, bills, configuration, dashboard, access control
- No significant issues found → system **accepted by users**

## Slide 9 — Usability Testing (SUS)
- *System Usability Scale* — 10 statements, 6 real respondents (1 owner, 2 cashiers, 2 waiters)
- **Average SUS score = 75.8**
- Category **Acceptable**, adjective rating **Good** (Bangor et al., 2009)

## Slide 10 — Efficiency Testing (Before vs After)
- Payment processing: **79.6% faster**
- One full transaction: **41.0% faster**
- Split-tender payment (2 methods): **48.6% faster**
- Order input: system slightly slower (~33%) — honestly, writing on paper is more concise; the advantage lies in **automatic price & change calculation**
- Reconciliation: manual summation (~27s) → **automatic**, plus per-bank breakdown to match against the bank account
- Stock: deducted automatically + opname produces a **variance figure + audit trail** (never available in the manual book)

## Slide 11 — Conclusion
- The system **answers all three research problems**:
  1. Speeds up transactions (payment 79.6%, full transaction 41%, split-tender 48.6% faster).
  2. Speeds up reconciliation & helps reduce mismatch (per method/bank breakdown + automatic variance).
  3. Reduces stock mismatch (automatic deduction + reminders + audit-trailed opname).
- All UAT cases **Passed**, SUS **75.8 (Good)** → the system is **feasible & accepted** for daily restaurant operations.

## Slide 12 — Documentation
- *(Photos: cashier/waiter inputting orders on phones, POS screen, owner dashboard, owner using the system)*

## Slide 13 — Thank You
- THANK YOU
