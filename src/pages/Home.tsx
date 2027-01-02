import { useState, useMemo } from 'react'
import { Eye, EyeOff, ChevronDown, ChevronUp, Trash2, Bell } from 'lucide-react'
import { useAppStore } from '@/store/app'
import { useData } from '@/hooks/useData'
import { useStats } from '@/hooks/useStats'
import { QuickExpenseEntry } from '@/components/expenses/QuickExpenseEntry'
import { TransactionDetail } from '@/components/expenses/TransactionDetail'
import { CategoryIcon } from '@/components/ui/CategoryIcon'
import { AmountDisplay } from '@/components/ui/AmountDisplay'
import { Card } from '@/components/ui/Card'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import type { Transaction, Subcategory, RecurringExpense, Frequency } from '@/types'
import { getMonthRange, generateId, nowSGT, toSGTDatetime, todaySGT } from '@/lib/utils'
import { DEFAULT_SUBCATEGORIES } from '@/data/categories'
import { format, parseISO, addWeeks, addMonths, addYears, addDays } from 'date-fns'

function advanceDate(date: string, freq: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual'): string {
  const d = parseISO(date)
  switch (freq) {
    case 'weekly': return format(addWeeks(d, 1), 'yyyy-MM-dd')
    case 'biweekly': return format(addWeeks(d, 2), 'yyyy-MM-dd')
    case 'monthly': return format(addMonths(d, 1), 'yyyy-MM-dd')
    case 'quarterly': return format(addMonths(d, 3), 'yyyy-MM-dd')
    case 'annual': return format(addYears(d, 1), 'yyyy-MM-dd')
  }
}

const FREQ_LABELS: Record<string, string> = { weekly: 'Weekly', biweekly: 'Bi-weekly', monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annually' }

function RecurringWidget() {
  const { recurringExpenses, categories, transactions, foreignCurrencies } = useAppStore()
  const { saveTransaction, editRecurring, deleteRecurring, saveRecurring, editTransaction } = useData()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [editRec, setEditRec] = useState<RecurringExpense | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [editCurrencyCode, setEditCurrencyCode] = useState('SGD')
  const [editDate, setEditDate] = useState('')
  const [editFreq, setEditFreq] = useState<Frequency>('monthly')
  const activeFX = foreignCurrencies.filter((fc) => fc.is_active)
  const today = format(new Date(), 'yyyy-MM-dd')

  const active = recurringExpenses.filter((r) => r.is_active)
  const inactive = recurringExpenses.filter((r) => !r.is_active)

  // Recurring transactions that have no matching schedule entry
  const scheduledIds = useMemo(() => new Set(recurringExpenses.map((r) => r.id)), [recurringExpenses])
  // Key by category+amount to detect transactions already covered by an existing schedule
  const scheduledKeys = useMemo(
    () => new Set(recurringExpenses.map((r) => `${r.category_id}:${r.amount}`)),
    [recurringExpenses]
  )
  const unlinked = useMemo(() => {
    const seen = new Set<string>()
    const result: (typeof transactions)[0][] = []
    for (const tx of transactions) {
      if (!tx.is_recurring) continue
      if (tx.recurring_expense_id && scheduledIds.has(tx.recurring_expense_id)) continue
      // Skip if already represented by an existing schedule (same category + amount)
      if (scheduledKeys.has(`${tx.category_id}:${tx.amount}`)) continue
      const key = `${tx.category_id}:${tx.description ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      result.push(tx)
    }
    return result
  }, [transactions, scheduledIds, scheduledKeys])

  if (recurringExpenses.length === 0 && unlinked.length === 0) return null

  const fmtNextDate = (d: string) => {
    if (d <= today) return 'Overdue'
    const diff = Math.round((new Date(d).getTime() - new Date(today).getTime()) / 86400000)
    if (diff === 1) return 'Tomorrow'
    if (diff <= 7) return `In ${diff} days`
    return format(parseISO(d), 'd MMM yyyy')
  }

  const handleSkip = (rec: RecurringExpense) => {
    editRecurring({ ...rec, next_payment_date: advanceDate(rec.next_payment_date, rec.frequency), updated_at: nowSGT() })
    toast(`${rec.name} skipped — next payment moved forward`, { type: 'info' })
  }

  const openEdit = (rec: RecurringExpense) => {
    setEditRec(rec)
    // If this recurring has a foreign currency original, edit in that currency
    if (rec.original_currency && rec.original_amount) {
      setEditCurrencyCode(rec.original_currency)
      setEditAmount((rec.original_amount / 100).toFixed(2))
    } else {
      setEditCurrencyCode('SGD')
      setEditAmount((rec.amount / 100).toFixed(2))
    }
    setEditDate(rec.next_payment_date)
    setEditFreq(rec.frequency)
  }

  const saveEdit = () => {
    if (!editRec) return
    const selectedFX = activeFX.find((fc) => fc.code === editCurrencyCode) ?? null
    const inputCents = Math.round(parseFloat(editAmount) * 100)
    const sgdCents = selectedFX ? Math.round(inputCents / selectedFX.rate) : inputCents
    editRecurring({
      ...editRec,
      amount: sgdCents,
      original_amount: selectedFX ? inputCents : null,
      original_currency: selectedFX ? editCurrencyCode : null,
      next_payment_date: editDate,
      frequency: editFreq,
      updated_at: nowSGT(),
    })
    toast(`${editRec.name} updated`, { type: 'success' })
    setEditRec(null)
  }

  const handleDismissUnlinked = (tx: typeof transactions[0]) => {
    editTransaction(tx.id, { is_recurring: false, recurring_expense_id: null })
    toast(`${tx.description || 'Recurring'} removed from list`, {
      type: 'info',
      action: {
        label: 'Undo',
        onClick: () => editTransaction(tx.id, { is_recurring: true }),
      },
    })
  }

  const handleDelete = (rec: RecurringExpense) => {
    deleteRecurring(rec.id)
    setEditRec(null)
    toast(`${rec.name} removed`, {
      type: 'info',
      action: {
        label: 'Undo',
        onClick: () => saveRecurring(rec),
      },
    })
  }

  return (
    <>
      <Card className="mx-4 md:mx-0 overflow-hidden">
        <button
          onClick={() => setOpen(!open)}
          className="w-full flex items-center justify-between px-4 py-3"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Recurring</span>
            <span className="text-xs text-gray-400">{active.length + unlinked.length} active{inactive.length > 0 ? ` · ${inactive.length} ended` : ''}</span>
          </div>
          {open ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
        </button>

        {open && (
          <div className="border-t border-gray-100 dark:border-gray-800 divide-y divide-gray-50 dark:divide-gray-800/50">
            {active.map((rec) => {
              const cat = categories.find((c) => c.id === rec.category_id)
              const isOverdue = rec.next_payment_date <= today
              const nextLabel = fmtNextDate(rec.next_payment_date)
              return (
                <div key={rec.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {cat && <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{rec.name}</span>
                        <span className="text-[10px] font-medium text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded-full flex-shrink-0">{FREQ_LABELS[rec.frequency]}</span>
                        {isOverdue && <span className="text-[10px] font-medium text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400 px-1.5 py-0.5 rounded-full flex-shrink-0">Overdue</span>}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        ${(rec.amount / 100).toFixed(2)}
                        {rec.original_currency && rec.original_amount && (
                          <span className="text-gray-400"> ({rec.original_currency} {(rec.original_amount / 100).toFixed(2)})</span>
                        )}
                        {' · '}Next: <span className={isOverdue ? 'text-red-500 dark:text-red-400 font-medium' : ''}>{nextLabel}</span>
                      </p>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button
                        onClick={() => openEdit(rec)}
                        className="rounded-lg bg-primary-600 text-white text-xs font-medium px-2.5 py-1.5"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleSkip(rec)}
                        className="rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-xs font-medium px-2.5 py-1.5"
                      >
                        Skip
                      </button>
                      <button
                        onClick={() => handleDelete(rec)}
                        className="rounded-lg bg-gray-100 dark:bg-gray-800 text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500 transition-colors p-1.5"
                        title="Delete recurring schedule"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
            {unlinked.length > 0 && (
              <div className="px-4 py-2 border-t border-gray-100 dark:border-gray-800">
                <p className="text-xs font-medium text-amber-500 dark:text-amber-400 uppercase tracking-wide mb-2">No schedule set</p>
                {unlinked.map((tx) => {
                  const cat = categories.find((c) => c.id === tx.category_id)
                  return (
                    <div key={tx.id} className="flex items-center gap-3 py-2">
                      {cat && <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />}
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block">{tx.description || cat?.name}</span>
                        <p className="text-xs text-gray-500 dark:text-gray-400">${(tx.amount / 100).toFixed(2)} · Recurring</p>
                      </div>
                      <button
                        onClick={() => handleDismissUnlinked(tx)}
                        className="rounded-lg bg-gray-100 dark:bg-gray-800 text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500 transition-colors p-1.5 flex-shrink-0"
                        title="Remove from list"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            {inactive.length > 0 && (
              <div className="px-4 py-2">
                <p className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-2">Inactive</p>
                {inactive.map((rec) => {
                  const cat = categories.find((c) => c.id === rec.category_id)
                  return (
                    <div key={rec.id} className="flex items-center gap-3 py-2 opacity-50">
                      {cat && <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-600 dark:text-gray-400 truncate">{rec.name}</span>
                          <span className="text-[10px] font-medium text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded-full flex-shrink-0">{FREQ_LABELS[rec.frequency]}</span>
                        </div>
                        <p className="text-xs text-gray-400">${(rec.amount / 100).toFixed(2)} · Ended</p>
                      </div>
                      <button
                        onClick={() => handleDelete(rec)}
                        className="rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-xs font-medium px-2.5 py-1.5"
                      >
                        Remove
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Edit Schedule Sheet */}
      <Sheet open={editRec !== null} onClose={() => setEditRec(null)} title="Edit Schedule">
        {editRec && (
          <div className="px-5 flex flex-col gap-4 pb-6">
            {activeFX.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Currency</label>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setEditCurrencyCode('SGD')}
                    className={`rounded-xl px-3 py-1.5 text-sm font-medium transition-all ${editCurrencyCode === 'SGD' ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                  >$ SGD</button>
                  {activeFX.map((fc) => (
                    <button
                      key={fc.id}
                      onClick={() => setEditCurrencyCode(fc.code)}
                      className={`rounded-xl px-3 py-1.5 text-sm font-medium transition-all ${editCurrencyCode === fc.code ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                    >{fc.symbol} {fc.code}</button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                Amount {editCurrencyCode !== 'SGD' && `(in ${editCurrencyCode})`}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-gray-400">
                  {activeFX.find((fc) => fc.code === editCurrencyCode)?.symbol ?? '$'}
                </span>
                <input
                  type="number" min="0" step="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full rounded-xl bg-gray-50 dark:bg-gray-800 pl-7 pr-3 py-2.5 text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
                />
              </div>
              {editCurrencyCode !== 'SGD' && editAmount && parseFloat(editAmount) > 0 && (() => {
                const fx = activeFX.find((fc) => fc.code === editCurrencyCode)
                if (!fx) return null
                const sgd = Math.round(parseFloat(editAmount) * 100) / fx.rate
                return <p className="text-xs text-primary-600 dark:text-primary-400 mt-1">= ${(sgd / 100).toFixed(2)} SGD</p>
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Next payment date</label>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full rounded-xl bg-gray-50 dark:bg-gray-800 px-3 py-2.5 text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Frequency</label>
              <div className="flex flex-wrap gap-2">
                {(['weekly', 'biweekly', 'monthly', 'quarterly', 'annual'] as const).map((f) => (
                  <button key={f} onClick={() => setEditFreq(f)}
                    className={`rounded-xl px-3 py-1.5 text-sm font-medium transition-all ${editFreq === f ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                  >{FREQ_LABELS[f]}</button>
                ))}
              </div>
            </div>

            <button
              onClick={saveEdit}
              disabled={!editAmount || parseFloat(editAmount) <= 0}
              className="w-full rounded-xl bg-primary-600 text-white py-3 font-medium disabled:opacity-40"
            >
              Update Schedule
            </button>

            <button
              onClick={() => handleDelete(editRec)}
              className="w-full rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 py-3 font-medium text-sm"
            >
              Delete Recurring Schedule
            </button>
          </div>
        )}
      </Sheet>
    </>
  )
}

export function Home() {
  const {
    transactions, categories, paymentMethods, preferences,
    privacyMode, setPrivacyMode, isDemoMode, foreignCurrencies,
  } = useAppStore()
  const { saveTransaction, removeTransaction, saveRecurring } = useData()
  const stats = useStats()
  const { toast } = useToast()

  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null)

  // Build subcategory map from category names → DEFAULT_SUBCATEGORIES
  const subcategoryMap = useMemo(() => {
    const map: Record<string, Subcategory[]> = {}
    for (const cat of categories) {
      const names = DEFAULT_SUBCATEGORIES[cat.name] ?? []
      map[cat.id] = names.map((name, i) => ({
        id: `${cat.id}-sub-${i}`,
        category_id: cat.id,
        user_id: cat.user_id ?? null,
        name,
        sort_order: i + 1,
        is_archived: false,
        created_at: cat.created_at,
        updated_at: cat.updated_at,
      }))
    }
    return map
  }, [categories])

  // Category IDs sorted by usage frequency (most used first)
  const recentCategoryIds = useMemo(() => {
    const expenseTx = transactions.filter((t) => t.type === 'expense')
    const freq = new Map<string, number>()
    for (const t of expenseTx.slice(0, 100)) {
      freq.set(t.category_id, (freq.get(t.category_id) ?? 0) + 1)
    }
    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id)
  }, [transactions])

  // Payment methods sorted by usage frequency (most used first)
  const sortedPaymentMethods = useMemo(() => {
    const freq = new Map<string, number>()
    for (const t of transactions) {
      if (t.payment_method_id) {
        freq.set(t.payment_method_id, (freq.get(t.payment_method_id) ?? 0) + 1)
      }
    }
    return [...paymentMethods]
      .filter((p) => !p.is_archived)
      .sort((a, b) => (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0))
  }, [transactions, paymentMethods])

  const { start: monthStart, end: monthEnd } = getMonthRange()

  const topCategories = useMemo(() => {
    const expenses = transactions.filter((t) => {
      if (t.type !== 'expense') return false
      const date = t.transaction_date.split('T')[0]
      return date >= monthStart && date <= monthEnd
    })
    const catMap = new Map<string, number>()
    for (const t of expenses) {
      catMap.set(t.category_id, (catMap.get(t.category_id) ?? 0) + t.amount)
    }
    return [...catMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, amount]) => ({
        category: categories.find((c) => c.id === id),
        amount,
      }))
      .filter((x) => x.category)
  }, [transactions, categories, monthStart, monthEnd])

  const upcomingReminders = useMemo(() => {
    const { recurringExpenses } = useAppStore.getState()
    const today = todaySGT()
    const in2Days = format(addDays(parseISO(today), 2), 'yyyy-MM-dd')
    return recurringExpenses
      .filter((r) => r.is_active && r.next_payment_date >= today && r.next_payment_date <= in2Days)
      .sort((a, b) => a.next_payment_date.localeCompare(b.next_payment_date))
      .map((r) => {
        const daysUntil = Math.round((parseISO(r.next_payment_date).getTime() - parseISO(today).getTime()) / 86400000)
        const label = daysUntil === 0 ? 'Today' : daysUntil === 1 ? 'Tomorrow' : 'In 2 days'
        return { ...r, daysUntil, label }
      })
  }, [transactions])  // re-derive when data changes

  const handleSave = async (data: Parameters<typeof QuickExpenseEntry>[0]['onSave'] extends (d: infer D) => any ? D : never) => {
    try {
      const txType = data.fromSavings ? 'savings' : 'expense'
      const isRecurringExpense = data.isRecurring && txType === 'expense'
      const recurringId = isRecurringExpense ? generateId() : null

      const saved = await saveTransaction({
        categoryId: data.category.id,
        subcategoryId: data.subcategoryId,
        amount: data.amount,
        splitAmount: data.splitAmount,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRate: data.exchangeRate,
        paymentMethodId: data.paymentMethodId,
        description: data.description,
        transactionDate: data.transactionDate,
        notes: '',
        isNeeds: data.isNeeds,
        type: txType,
        isRecurring: isRecurringExpense,
        recurringExpenseId: recurringId,
      })
      if (saved) {
        if (recurringId) {
          const rec: RecurringExpense = {
            id: recurringId,
            user_id: saved.user_id,
            name: data.description || data.category.name,
            amount: data.amount,
            currency: 'SGD',
            original_amount: data.originalAmount ?? null,
            original_currency: data.originalCurrency ?? null,
            category_id: data.category.id,
            subcategory_id: data.subcategoryId,
            payment_method_id: data.paymentMethodId,
            frequency: data.recurringFrequency,
            next_payment_date: advanceDate(data.transactionDate.split('T')[0], data.recurringFrequency),
            end_date: data.recurringEndDate,
            is_active: true,
            auto_record: false,
            notes: null,
            created_at: nowSGT(),
            updated_at: nowSGT(),
            category: data.category,
          }
          await saveRecurring(rec)
        }
        toast(data.fromSavings ? 'Savings drawdown recorded' : 'Expense saved', {
          type: 'success',
          action: {
            label: 'Undo',
            onClick: () => removeTransaction(saved.id),
          },
        })
      }
    } catch (err) {
      toast('Failed to save expense', { type: 'error' })
    }
  }

  const budgetPct = stats.monthBudget ? (stats.monthBudgetUsed / stats.monthBudget) * 100 : null
  const budgetColor = budgetPct === null ? 'bg-primary-500' : budgetPct >= 100 ? 'bg-red-500' : budgetPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'

  const now = new Date()
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="min-h-screen bg-primary-700 md:bg-gray-50 dark:bg-gray-950">
      {/* Mobile Header (hidden on desktop) */}
      <div
        className="md:hidden bg-gradient-to-br from-primary-600 to-primary-800 px-5 pb-6"
        style={{ paddingTop: 'max(3.5rem, calc(env(safe-area-inset-top, 0px) + 1.25rem))' }}
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-primary-200 text-sm">{greeting} 👋</p>
            <h1 className="text-white text-xl font-bold mt-0.5">My Expenses</h1>
          </div>
          <div className="flex items-center gap-2">
            {isDemoMode && (
              <span className="rounded-xl bg-amber-400/20 px-2.5 py-1 text-xs font-semibold text-amber-200">
                Demo
              </span>
            )}
            <button
              onClick={() => setPrivacyMode(!privacyMode)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white"
            >
              {privacyMode ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {/* Stats Row — mobile */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Today', value: stats.today },
            { label: 'This Week', value: stats.week },
            { label: 'This Month', value: stats.month },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-2xl bg-white/10 backdrop-blur-sm px-3 py-3">
              <p className="text-xs text-primary-200 mb-1">{label}</p>
              <AmountDisplay cents={value} size="lg" className="text-white font-bold" />
            </div>
          ))}
        </div>

        {stats.monthBudget && (
          <div className="mt-3 rounded-2xl bg-white/10 backdrop-blur-sm px-3 py-3">
            <div className="flex justify-between mb-1.5">
              <span className="text-xs text-primary-200">Monthly Budget</span>
              <span className="text-xs text-white font-medium">
                {privacyMode ? '••• / •••' : `$${(stats.monthBudgetUsed / 100).toFixed(0)} / $${(stats.monthBudget / 100).toFixed(0)}`}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/20">
              <div
                className={`h-1.5 rounded-full transition-all ${budgetColor}`}
                style={{ width: `${Math.min(100, budgetPct ?? 0)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Desktop Header (hidden on mobile) */}
      <div className="hidden md:flex items-center justify-between px-6 pt-8 pb-6">
        <div>
          <p className="text-gray-500 dark:text-gray-400 text-sm">{greeting} 👋</p>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-50 mt-0.5">Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          {isDemoMode && (
            <span className="rounded-xl bg-amber-100 dark:bg-amber-900/30 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Demo Mode
            </span>
          )}
          <button
            onClick={() => setPrivacyMode(!privacyMode)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
          >
            {privacyMode ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      {/* Desktop Stats Row */}
      <div className="hidden md:grid grid-cols-3 gap-4 px-6 mb-6">
        {[
          { label: 'Today', value: stats.today, emoji: '📅' },
          { label: 'This Week', value: stats.week, emoji: '📆' },
          { label: 'This Month', value: stats.month, emoji: '🗓️' },
        ].map(({ label, value, emoji }) => (
          <Card key={label} className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-base">{emoji}</span>
              <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
            </div>
            <AmountDisplay cents={value} size="xl" />
          </Card>
        ))}
      </div>

      {/* Main content area: 2-col on desktop */}
      <div className="md:grid md:grid-cols-[1fr_380px] md:gap-6 md:px-6 md:items-start">
        {/* Left: Quick Entry */}
        <div>
          {/* Mobile: overlap card */}
          <div className="mx-4 -mt-4 md:hidden">
            <Card className="overflow-hidden">
              <div className="px-5 pt-4 pb-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Add Expense</h2>
              </div>
              <QuickExpenseEntry
                categories={categories}
                subcategories={subcategoryMap}
                paymentMethods={sortedPaymentMethods}
                foreignCurrencies={foreignCurrencies}
                defaultPaymentMethodId={preferences?.default_payment_method_id}
                recentCategoryIds={recentCategoryIds}
                onSave={handleSave}
              />
            </Card>
          </div>

          {/* Desktop: regular card */}
          <div className="hidden md:block">
            <Card className="overflow-hidden">
              <div className="px-5 pt-4 pb-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Add Expense</h2>
              </div>
              <QuickExpenseEntry
                categories={categories}
                subcategories={subcategoryMap}
                paymentMethods={sortedPaymentMethods}
                foreignCurrencies={foreignCurrencies}
                defaultPaymentMethodId={preferences?.default_payment_method_id}
                recentCategoryIds={recentCategoryIds}
                onSave={handleSave}
              />
            </Card>
          </div>
        </div>

        {/* Upcoming payment reminders (next 2 days) */}
        {upcomingReminders.length > 0 && (
          <div className="mx-4 mt-3 md:mx-0 md:col-span-2">
            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3">
              <div className="flex items-center gap-1.5 mb-2">
                <Bell size={12} className="text-gray-400" />
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Upcoming payments</span>
              </div>
              <div className="flex flex-col gap-2">
                {upcomingReminders.map((r) => {
                  const cat = categories.find((c) => c.id === r.category_id)
                  return (
                    <div key={r.id} className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <span className="text-sm text-gray-400 dark:text-gray-500 truncate">{r.name}</span>
                        {cat && (
                          <span className="text-xs text-gray-300 dark:text-gray-600 ml-1.5">· {cat.name}</span>
                        )}
                      </div>
                      <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0">{r.label}</span>
                      <span className="text-sm font-medium text-gray-400 dark:text-gray-500 flex-shrink-0">
                        ${(r.amount / 100).toFixed(2)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Right: Top Categories + Recent */}
        <div className="mt-5 md:mt-0 flex flex-col gap-4 pb-24 md:pb-10">
          {/* Budget bar on desktop */}
          {stats.monthBudget && (
            <Card className="hidden md:block p-4">
              <div className="flex justify-between mb-2">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Monthly Budget</span>
                <span className="text-xs text-gray-500">
                  {privacyMode ? '••• / •••' : `$${(stats.monthBudgetUsed / 100).toFixed(0)} / $${(stats.monthBudget / 100).toFixed(0)}`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                <div
                  className={`h-2 rounded-full transition-all ${budgetColor}`}
                  style={{ width: `${Math.min(100, budgetPct ?? 0)}%` }}
                />
              </div>
            </Card>
          )}

          {/* Top Categories */}
          {topCategories.length > 0 && (
            <Card className="mx-4 p-4 md:mx-0">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                Top categories this month
              </h2>
              <div className="flex flex-col gap-2">
                {topCategories.map(({ category: cat, amount }) => {
                  const monthTotal = stats.month
                  const pct = monthTotal > 0 ? (amount / monthTotal) * 100 : 0
                  return (
                    <div key={cat!.id} className="flex items-center gap-3">
                      <CategoryIcon icon={cat!.icon} color={cat!.color} size="sm" />
                      <div className="flex-1">
                        <div className="flex justify-between mb-1">
                          <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{cat!.name}</span>
                          <AmountDisplay cents={amount} size="md" />
                        </div>
                        <div className="h-1 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                          <div
                            className="h-1 rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: cat!.color }}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </Card>
          )}

          {/* Recurring Expenses */}
          <RecurringWidget />

        </div>
      </div>

      {/* Transaction Detail Sheet */}
      <Sheet
        open={selectedTx !== null}
        onClose={() => setSelectedTx(null)}
        title="Transaction"
      >
        {selectedTx && (
          <TransactionDetail
            transaction={selectedTx}
            onDelete={() => {
              removeTransaction(selectedTx.id)
              setSelectedTx(null)
              toast('Transaction deleted', {
                type: 'info',
                action: {
                  label: 'Undo',
                  onClick: async () => {
                    const { addTransaction } = useAppStore.getState()
                    addTransaction(selectedTx)
                  },
                },
              })
            }}
            onClose={() => setSelectedTx(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
