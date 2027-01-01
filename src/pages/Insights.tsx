import { useMemo, useState, useCallback } from 'react'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import { subMonths, startOfMonth, endOfMonth, format, parseISO, eachDayOfInterval } from 'date-fns'
import { ChevronDown, ChevronUp, RefreshCw, TrendingUp, TrendingDown } from 'lucide-react'

const PM_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#14b8a6', '#f97316', '#a855f7']
import { useAppStore } from '@/store/app'
import { useCategorySpending } from '@/hooks/useStats'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { AmountDisplay } from '@/components/ui/AmountDisplay'
import { CategoryIcon } from '@/components/ui/CategoryIcon'
import { PeriodSelector, periodToRange } from '@/components/ui/PeriodSelector'
import { cn, todaySGT } from '@/lib/utils'

type RangeMonths = 1 | 3 | 6 | 12
const RANGES: { value: RangeMonths; label: string }[] = [
  { value: 1, label: '1M' },
  { value: 3, label: '3M' },
  { value: 6, label: '6M' },
  { value: 12, label: '12M' },
]

const FREQ_LABEL: Record<string, string> = {
  weekly: 'Weekly', biweekly: 'Biweekly', monthly: 'Monthly',
  quarterly: 'Quarterly', annual: 'Annual',
}

const toMonthly = (amount: number, freq: string): number => {
  if (freq === 'weekly') return (amount * 52) / 12
  if (freq === 'biweekly') return (amount * 26) / 12
  if (freq === 'monthly') return amount
  if (freq === 'quarterly') return amount / 3
  if (freq === 'annual') return amount / 12
  return amount
}

export function Insights() {
  const { transactions, categories, recurringExpenses, privacyMode, savingsOpeningBalance } = useAppStore()
  const now = new Date()
  const [activeTab, setActiveTab] = useState<'expenses' | 'savings'>(() => {
    try { return (localStorage.getItem('insights-tab') as 'expenses' | 'savings') || 'expenses' } catch { return 'expenses' }
  })
  const setActiveTabPersist = (tab: 'expenses' | 'savings') => {
    try { localStorage.setItem('insights-tab', tab) } catch {}
    setActiveTab(tab)
  }
  const [projRange, setProjRange] = useState<1 | 3 | 5 | 10>(5)
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear())
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [rangeMonths, setRangeMonths] = useState<RangeMonths>(1)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const [expandedPmId, setExpandedPmId] = useState<string | null>(null)
  const [recurringListExpanded, setRecurringListExpanded] = useState(false)
  const [recSort, setRecSort] = useState<'amount' | 'category' | 'date'>('amount')

  const { start, end } = useMemo(() => {
    const endMonthDate = new Date(year, month - 1, 1)
    const endDate = endOfMonth(endMonthDate)
    const startDate = startOfMonth(subMonths(endMonthDate, rangeMonths - 1))
    return {
      start: format(startDate, 'yyyy-MM-dd'),
      end: format(endDate, 'yyyy-MM-dd'),
    }
  }, [year, month, rangeMonths])

  const periodLabel = useMemo(() => {
    if (rangeMonths === 1) return format(new Date(year, month - 1, 1), 'MMMM yyyy')
    const s = format(parseISO(start), 'MMM yyyy')
    const e = format(parseISO(end), 'MMM yyyy')
    return `${s} – ${e}`
  }, [rangeMonths, year, month, start, end])

  const catSpending = useCategorySpending(start, end)

  const today = todaySGT()
  const expenses = useMemo(() => {
    return transactions.filter((t) => {
      if (t.type !== 'expense') return false
      const date = t.transaction_date.split('T')[0]
      if (date > today) return false  // exclude future-dated / upcoming recurring
      return date >= start && date <= end
    })
  }, [transactions, start, end, today])

  // Personal spending uses split_amount when set (user's actual portion)
  const totalSpend = expenses.reduce((s, t) => s + (t.split_amount != null ? t.split_amount : t.amount), 0)

  const incomeForPeriod = useMemo(() => {
    return transactions
      .filter((t) => {
        if (t.type !== 'income') return false
        const date = t.transaction_date.split('T')[0]
        return date >= start && date <= end
      })
      .reduce((s, t) => s + t.amount, 0)
  }, [transactions, start, end])

  const overspent = incomeForPeriod > 0 && totalSpend > incomeForPeriod
  const remaining = Math.max(0, incomeForPeriod - totalSpend)
  const overspentAmt = Math.max(0, totalSpend - incomeForPeriod)
  const spendPct = incomeForPeriod > 0 ? (totalSpend / incomeForPeriod) * 100 : 0

  const incomeExpenseData = useMemo(() => {
    if (incomeForPeriod === 0 && totalSpend === 0) return [{ name: 'No data', value: 1, color: '#e5e7eb' }]
    if (incomeForPeriod === 0) return [{ name: 'Expenses', value: totalSpend, color: '#ef4444' }]
    const expenseSlice = Math.min(totalSpend, incomeForPeriod)
    const remainingSlice = Math.max(0, incomeForPeriod - totalSpend)
    const result = []
    if (expenseSlice > 0) result.push({ name: 'Expenses', value: expenseSlice, color: overspent ? '#ef4444' : 'var(--color-primary-500)' })
    if (remainingSlice > 0) result.push({ name: 'Remaining', value: remainingSlice, color: '#10b981' })
    return result
  }, [incomeForPeriod, totalSpend, overspent])

  const fmt = (cents: number) => privacyMode ? '••••' : `$${(cents / 100).toFixed(2)}`
  const fmtK = (cents: number) => privacyMode ? '••••' : `$${(cents / 100).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`

  const days = useMemo(() => {
    const s = parseISO(start)
    const e = parseISO(end)
    return eachDayOfInterval({ start: s, end: e }).length
  }, [start, end])
  const avgDaily = days > 0 ? totalSpend / days : 0

  const trendData = useMemo(() => {
    if (rangeMonths === 1) {
      const map = new Map<string, number>()
      for (const t of expenses) {
        const date = t.transaction_date.split('T')[0]
        map.set(date, (map.get(date) ?? 0) + t.amount)
      }
      return Array.from(map.entries())
        .sort(([a], [b]) => (a > b ? 1 : -1))
        .map(([date, amount]) => ({
          label: format(parseISO(date), 'd MMM'),
          amount: amount / 100,
        }))
    }
    const map = new Map<string, number>()
    for (const t of expenses) {
      const key = t.transaction_date.slice(0, 7)
      map.set(key, (map.get(key) ?? 0) + t.amount)
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, amount]) => ({
        label: format(parseISO(key + '-01'), 'MMM yy'),
        amount: amount / 100,
      }))
  }, [expenses, rangeMonths])

  const pieData = catSpending.slice(0, 8).map((cs) => ({
    name: cs.category.name,
    value: cs.amount / 100,
    color: cs.category.color,
  }))

  const selectedCategory = useMemo(
    () => catSpending.find((cs) => cs.category.id === selectedCategoryId) ?? null,
    [catSpending, selectedCategoryId]
  )

  const categoryTransactions = useMemo(() => {
    if (!selectedCategoryId) return []
    return expenses
      .filter((t) => t.category_id === selectedCategoryId)
      .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))
  }, [expenses, selectedCategoryId])

  const pmSpending = useMemo(() => {
    const map = new Map<string, {
      id: string
      name: string
      fullAmount: number  // total charged to card
      myAmount: number    // user's personal portion (split_amount when set, else full)
      cats: Map<string, { catId: string; catName: string; catColor: string; catIcon: string; fullAmount: number; myAmount: number; count: number }>
    }>()
    for (const t of expenses) {
      const key = t.payment_method_id ?? '__cash__'
      const name = t.payment_method?.name ?? 'Cash / Other'
      const full = t.amount
      const my = t.split_amount != null ? t.split_amount : t.amount
      const existing = map.get(key)
      if (!existing) {
        map.set(key, { id: key, name, fullAmount: full, myAmount: my, cats: new Map() })
      } else {
        existing.fullAmount += full
        existing.myAmount += my
      }
      const pm = map.get(key)!
      const catKey = t.category_id
      const catExisting = pm.cats.get(catKey)
      if (!catExisting) {
        pm.cats.set(catKey, {
          catId: catKey,
          catName: t.category?.name ?? 'Uncategorized',
          catColor: t.category?.color ?? '#9ca3af',
          catIcon: t.category?.icon ?? 'circle-ellipsis',
          fullAmount: full,
          myAmount: my,
          count: 1,
        })
      } else {
        catExisting.fullAmount += full
        catExisting.myAmount += my
        catExisting.count++
      }
    }
    const totalFull = Array.from(map.values()).reduce((s, pm) => s + pm.fullAmount, 0)
    return Array.from(map.values())
      .sort((a, b) => b.fullAmount - a.fullAmount)
      .map((pm) => ({
        id: pm.id,
        name: pm.name,
        fullAmount: pm.fullAmount / 100,
        myAmount: pm.myAmount / 100,
        hasSplit: pm.myAmount !== pm.fullAmount,
        pct: totalFull > 0 ? (pm.fullAmount / totalFull) * 100 : 0,
        cats: Array.from(pm.cats.values())
          .sort((a, b) => b.fullAmount - a.fullAmount)
          .map((c) => ({ ...c, fullAmount: c.fullAmount / 100, myAmount: c.myAmount / 100 })),
      }))
  }, [expenses])

  const recurringData = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const active = recurringExpenses.filter(
      (r) => r.is_active && (!r.end_date || r.end_date >= today)
    )

    // Split: short-cycle (weekly/biweekly/monthly) vs periodic (quarterly/annual)
    const shortCycle = active.filter((r) => ['weekly', 'biweekly', 'monthly'].includes(r.frequency))
    const periodic   = active.filter((r) => ['quarterly', 'annual'].includes(r.frequency))

    const monthlyOnly = shortCycle.reduce((s, r) => s + toMonthly(r.amount, r.frequency), 0)
    const annualOnly  = periodic.reduce((s, r) => {
      if (r.frequency === 'annual')    return s + r.amount
      if (r.frequency === 'quarterly') return s + r.amount * 4
      return s
    }, 0)
    // Blended average across everything
    const totalMonthly = active.reduce((s, r) => s + toMonthly(r.amount, r.frequency), 0)

    const catMap = new Map<string, { name: string; color: string; monthly: number; count: number }>()
    for (const r of active) {
      const cat = categories.find((c) => c.id === r.category_id) ?? r.category
      const key = r.category_id
      const monthly = toMonthly(r.amount, r.frequency)
      const existing = catMap.get(key)
      if (existing) { existing.monthly += monthly; existing.count++ }
      else catMap.set(key, { name: cat?.name ?? 'Other', color: cat?.color ?? '#6366f1', monthly, count: 1 })
    }

    const byCategory = Array.from(catMap.values())
      .sort((a, b) => b.monthly - a.monthly)
      .map((c) => ({ ...c, pct: totalMonthly > 0 ? (c.monthly / totalMonthly) * 100 : 0 }))

    const activeWithCat = active.map((r) => ({
      ...r,
      resolvedCategory: categories.find((c) => c.id === r.category_id) ?? r.category,
    }))

    return { active, totalMonthly, monthlyOnly, annualOnly, byCategory, activeWithCat }
  }, [recurringExpenses, categories])

  // ── Savings tab data ─────────────────────────────────────────────────────

  // Last 13 months (12 past complete + current)
  const savingsHistory = useMemo(() => {
    const today = new Date()
    return Array.from({ length: 13 }, (_, i) => {
      const monthDate = subMonths(startOfMonth(today), 12 - i)
      const monthKey = format(monthDate, 'yyyy-MM')
      const isCurrentMonth = i === 12

      const monthIncome = transactions
        .filter((t) => t.type === 'income' && t.transaction_date.slice(0, 7) === monthKey)
        .reduce((s, t) => s + t.amount, 0)
      const monthExpenses = transactions
        .filter((t) => t.type === 'expense' && t.transaction_date.slice(0, 7) === monthKey)
        .reduce((s, t) => s + t.amount, 0)
      // Investment wallet deposits marked "deduct from savings" reduce the savings figure
      const monthInvestments = transactions
        .filter((t) => t.type === 'investment' && t.is_needs === true && t.transaction_date.slice(0, 7) === monthKey)
        .reduce((s, t) => s + t.amount, 0)
      const actual = monthIncome - monthExpenses - monthInvestments
      const hasData = monthIncome > 0 || monthExpenses > 0 || monthInvestments > 0

      return { monthKey, label: format(monthDate, 'MMM yyyy'), actual, income: monthIncome, expenses: monthExpenses, investments: monthInvestments, hasData, isCurrentMonth }
    })
  }, [transactions])

  // Monthly projection = average of all complete months where savings were positive (drawdowns excluded)
  const monthlyProjection = useMemo(() => {
    const today = new Date()
    const thisMonthKey = format(startOfMonth(today), 'yyyy-MM')
    const monthKeys = new Set(
      transactions
        .filter((t) => t.transaction_date.slice(0, 7) < thisMonthKey)
        .map((t) => t.transaction_date.slice(0, 7))
    )
    const posMonths: number[] = []
    for (const mk of monthKeys) {
      const inc = transactions.filter((t) => t.type === 'income' && t.transaction_date.slice(0, 7) === mk).reduce((s, t) => s + t.amount, 0)
      const exp = transactions.filter((t) => t.type === 'expense' && t.transaction_date.slice(0, 7) === mk).reduce((s, t) => s + t.amount, 0)
      const inv = transactions.filter((t) => t.type === 'investment' && t.is_needs === true && t.transaction_date.slice(0, 7) === mk).reduce((s, t) => s + t.amount, 0)
      const actual = inc - exp - inv // savings generated, without drawdowns
      if (actual > 0) posMonths.push(actual)
    }
    if (posMonths.length === 0) return null
    return posMonths.reduce((s, v) => s + v, 0) / posMonths.length
  }, [transactions])

  // Keep avgMonthlySavings as alias for projection chart backward-compat
  const avgMonthlySavings = monthlyProjection

  const totalSavedToDate = useMemo(() => {
    return savingsHistory.filter((m) => !m.isCurrentMonth && m.hasData).reduce((s, m) => s + m.actual, 0)
  }, [savingsHistory])

  // Years that have any transaction data (for year dropdown)
  const availableYears = useMemo(() => {
    const today = new Date()
    const currentYear = today.getFullYear()
    const years = new Set<number>([currentYear])
    transactions.forEach((t) => {
      const yr = parseInt(t.transaction_date.slice(0, 4))
      if (yr >= 2020 && yr <= currentYear) years.add(yr)
    })
    return Array.from(years).sort((a, b) => b - a)
  }, [transactions])

  // Jan-Dec monthly data for the selected year
  const savingsDataForYear = useMemo(() => {
    const today = new Date()
    const thisMonthDate = startOfMonth(today)
    return Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1
      const monthKey = `${selectedYear}-${String(monthNum).padStart(2, '0')}`
      const monthDate = new Date(selectedYear, i, 1)
      const isPast = monthDate < thisMonthDate
      const isCurrentMonth = monthDate.getTime() === thisMonthDate.getTime()
      const isFuture = !isPast && !isCurrentMonth

      const income = transactions.filter((t) => t.type === 'income' && t.transaction_date.slice(0, 7) === monthKey).reduce((s, t) => s + t.amount, 0)
      const expenses = transactions.filter((t) => t.type === 'expense' && t.transaction_date.slice(0, 7) === monthKey).reduce((s, t) => s + t.amount, 0)
      const invDeductions = transactions.filter((t) => t.type === 'investment' && t.is_needs === true && t.transaction_date.slice(0, 7) === monthKey).reduce((s, t) => s + t.amount, 0)
      const drawdownTxs = transactions.filter((t) => t.type === 'savings' && t.transaction_date.slice(0, 7) === monthKey)
      const drawdownTotal = drawdownTxs.reduce((s, t) => s + t.amount, 0)
      const actual = income - expenses - invDeductions
      const net = actual - drawdownTotal
      const hasData = income > 0 || expenses > 0 || invDeductions > 0 || drawdownTotal > 0
      return { monthNum, monthKey, shortLabel: format(new Date(selectedYear, i, 1), 'MMM'), isPast, isCurrentMonth, isFuture, income, expenses, invDeductions, drawdownTxs, drawdownTotal, actual, net, hasData }
    })
  }, [transactions, selectedYear])

  const ytdSavings = useMemo(() => {
    return savingsDataForYear.filter((m) => m.isPast || m.isCurrentMonth).reduce((s, m) => s + m.net, 0)
  }, [savingsDataForYear])

  const fiveYearProjection = monthlyProjection !== null ? monthlyProjection * 60 : null

  // Current savings balance = opening balance + sum of completed past months' net savings
  // Only completed months (before current month) are counted — current month is still open
  const currentSavingsBalance = useMemo(() => {
    const thisMonthKey = format(startOfMonth(new Date()), 'yyyy-MM')
    const completedTxs = transactions.filter((t) => t.transaction_date.slice(0, 7) < thisMonthKey)
    const income = completedTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    const expenses = completedTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const invDeductions = completedTxs.filter((t) => t.type === 'investment' && t.is_needs === true).reduce((s, t) => s + t.amount, 0)
    const drawdowns = transactions.filter((t) => t.type === 'savings').reduce((s, t) => s + t.amount, 0)
    return savingsOpeningBalance + (income - expenses - invDeductions) - drawdowns
  }, [transactions, savingsOpeningBalance])

  // Projection data — adapts to 1yr (monthly) / 3yr / 5yr / 10yr (yearly)
  const projectionData = useMemo(() => {
    if (avgMonthlySavings === null) return []
    const today = new Date()
    const currentYear = today.getFullYear()
    const currentMonth = today.getMonth() + 1

    if (projRange === 1) {
      // Monthly bars Jan–Dec of current year
      let cumulative = 0
      return Array.from({ length: 12 }, (_, i) => {
        const monthNum = i + 1
        const monthKey = `${currentYear}-${String(monthNum).padStart(2, '0')}`
        const monthData = savingsHistory.find((m) => m.monthKey === monthKey)
        let savings: number
        let isActual: boolean
        if (monthNum <= currentMonth) {
          // Past or current month — show actual if data exists, otherwise 0 (never project backwards)
          savings = monthData?.hasData ? monthData.actual : 0
          isActual = true
        } else {
          // Future month — project using average
          savings = avgMonthlySavings
          isActual = false
        }
        cumulative += savings
        return { label: format(new Date(currentYear, i, 1), 'MMM'), savings: savings / 100, cumulative: cumulative / 100, isActual }
      })
    }

    // Year-by-year for 3yr / 5yr / 10yr
    let cumulative = 0
    return Array.from({ length: projRange }, (_, y) => {
      const yr = currentYear + y
      let annual: number
      if (y === 0) {
        const pastThisYear = savingsHistory.filter((m) => !m.isCurrentMonth && m.monthKey.startsWith(`${yr}`) && m.hasData)
        const actualPast = pastThisYear.reduce((s, m) => s + m.actual, 0)
        const currentSoFar = savingsHistory.find((m) => m.isCurrentMonth)?.actual ?? 0
        const futureMonths = 12 - currentMonth // months after current month
        annual = actualPast + currentSoFar + futureMonths * avgMonthlySavings
      } else {
        annual = avgMonthlySavings * 12
      }
      cumulative += annual
      return { year: `${yr}`, annual: annual / 100, cumulative: cumulative / 100 }
    })
  }, [savingsHistory, avgMonthlySavings, projRange])

  // ────────────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <PageHeader title="Insights" subtitle={activeTab === 'expenses' ? periodLabel : 'Savings overview'} />

      {/* Tab toggle */}
      <div className="px-5 mb-3">
        <div className="flex rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-1">
          <button
            onClick={() => setActiveTabPersist('expenses')}
            className={cn(
              'flex-1 rounded-lg py-2 text-sm font-semibold transition-all',
              activeTab === 'expenses'
                ? 'bg-primary-600 text-white shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
            )}
          >
            Expenses
          </button>
          <button
            onClick={() => setActiveTabPersist('savings')}
            className={cn(
              'flex-1 rounded-lg py-2 text-sm font-semibold transition-all',
              activeTab === 'savings'
                ? 'bg-primary-600 text-white shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
            )}
          >
            Savings
          </button>
        </div>
      </div>

      {/* ── EXPENSES TAB ──────────────────────────────────────────────────── */}
      {activeTab === 'expenses' && (
        <>
          <div className="px-5 mb-2 flex items-center gap-3">
            <div className="flex gap-1 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-1">
              {RANGES.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => setRangeMonths(value)}
                  className={cn(
                    'rounded-lg px-3 py-1 text-xs font-semibold transition-all',
                    rangeMonths === value
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {rangeMonths === 1 && (
            <PeriodSelector
              transactions={transactions}
              year={year}
              month={month}
              onChange={(y, m) => { setYear(y); setMonth(m) }}
            />
          )}

          <div className="px-5 flex flex-col gap-4 pb-8 md:grid md:grid-cols-2">
            <div className="grid grid-cols-2 gap-3 md:col-span-2">
              {[
                { label: 'Total Spent', value: totalSpend },
                { label: 'Daily Average', value: avgDaily },
              ].map(({ label, value }) => (
                <Card key={label} className="p-4">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{label}</p>
                  <AmountDisplay cents={Math.round(value)} size="lg" />
                </Card>
              ))}
            </div>

            <Card className="p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Income vs Expenses</h3>
              <div className="flex flex-col items-center gap-4">
                <div className="relative" style={{ width: 160, height: 160 }}>
                  <ResponsiveContainer width={160} height={160}>
                    <PieChart>
                      <Pie
                        data={incomeExpenseData}
                        cx="50%" cy="50%"
                        innerRadius={50} outerRadius={72}
                        dataKey="value"
                        startAngle={90} endAngle={-270}
                        paddingAngle={incomeExpenseData.length > 1 ? 2 : 0}
                        strokeWidth={0}
                      >
                        {incomeExpenseData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    {incomeForPeriod === 0 && totalSpend === 0 ? (
                      <span className="text-xs text-gray-400">No data</span>
                    ) : incomeForPeriod === 0 ? (
                      <>
                        <span className="text-xs text-gray-400 mb-0.5">Spent</span>
                        <span className="text-sm font-bold text-gray-900 dark:text-gray-50">{fmt(totalSpend)}</span>
                      </>
                    ) : overspent ? (
                      <>
                        <span className="text-xs text-red-500 font-semibold">Over by</span>
                        <span className="text-sm font-bold text-red-500">{fmt(overspentAmt)}</span>
                      </>
                    ) : (
                      <>
                        <span className="text-2xl font-bold text-gray-900 dark:text-gray-50">{Math.round(spendPct)}%</span>
                        <span className="text-xs text-gray-400">spent</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="w-full grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="text-xs text-gray-500">Income</span>
                    </div>
                    <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">{fmt(incomeForPeriod)}</span>
                  </div>
                  <div>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: overspent ? '#ef4444' : 'var(--color-primary-500)' }} />
                      <span className="text-xs text-gray-500">Spent</span>
                    </div>
                    <span className={cn('text-xs font-semibold', overspent ? 'text-red-500' : 'text-gray-800 dark:text-gray-200')}>{fmt(totalSpend)}</span>
                  </div>
                  <div>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <div className={cn('w-2 h-2 rounded-full', overspent ? 'bg-red-500' : 'bg-emerald-500')} />
                      <span className="text-xs text-gray-500">{overspent ? 'Over' : 'Left'}</span>
                    </div>
                    <span className={cn('text-xs font-semibold', overspent ? 'text-red-500' : 'text-emerald-600')}>
                      {overspent ? `-${fmt(overspentAmt)}` : fmt(remaining)}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            {trendData.length > 1 && (
              <Card className="p-4 md:col-span-2">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
                  {rangeMonths === 1 ? 'Daily Spending' : 'Monthly Spending'}
                </h3>
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart data={trendData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v >= 1000 ? `${(v/1000).toFixed(0)}k` : v}`} />
                    <Tooltip
                      formatter={(value) => [privacyMode ? '••••' : `$${Number(value).toFixed(2)}`, 'Amount']}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}
                    />
                    <Bar dataKey="amount" fill="var(--color-primary-600)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            )}

            {pmSpending.length > 0 && (
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Spending by Payment Method</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Tap a method to see category breakdown</p>
                </div>

                {/* Pie chart */}
                <div className="flex flex-col items-center gap-3 pt-4 pb-2 px-4">
                  <ResponsiveContainer width={160} height={160}>
                    <PieChart>
                      <Pie
                        data={pmSpending} cx="50%" cy="50%" innerRadius={50} outerRadius={72}
                        dataKey="fullAmount" startAngle={90} endAngle={-270}
                        paddingAngle={pmSpending.length > 1 ? 2 : 0} strokeWidth={0}
                      >
                        {pmSpending.map((_, i) => <Cell key={i} fill={PM_COLORS[i % PM_COLORS.length]} />)}
                      </Pie>
                      <Tooltip
                        formatter={(value) => [privacyMode ? '••••' : `$${Number(value).toFixed(2)}`, 'Charged']}
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)', fontSize: '12px' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="w-full grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {pmSpending.map((pm, i) => (
                      <div key={pm.id} className="flex items-center gap-2 min-w-0">
                        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: PM_COLORS[i % PM_COLORS.length] }} />
                        <span className="text-xs text-gray-600 dark:text-gray-400 truncate">{pm.name}</span>
                        <span className="text-xs font-medium text-gray-700 dark:text-gray-300 flex-shrink-0 ml-auto">{pm.pct.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Expandable rows */}
                <div className="divide-y divide-gray-50 dark:divide-gray-800/50 mt-2 border-t border-gray-100 dark:border-gray-800">
                  {pmSpending.map((pm, i) => {
                    const isOpen = expandedPmId === pm.id
                    return (
                      <div key={pm.id}>
                        <button
                          onClick={() => setExpandedPmId(isOpen ? null : pm.id)}
                          className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors text-left"
                        >
                          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5" style={{ backgroundColor: PM_COLORS[i % PM_COLORS.length] }} />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{pm.name}</span>
                            {pm.hasSplit && (
                              <p className="text-xs text-primary-500 dark:text-primary-400 mt-0.5">
                                My share: {privacyMode ? '••••' : `$${pm.myAmount.toFixed(2)}`}
                              </p>
                            )}
                          </div>
                          <div className="text-right flex-shrink-0 mr-2">
                            <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">{privacyMode ? '••••' : `$${pm.fullAmount.toFixed(2)}`}</p>
                            <p className="text-xs text-gray-400">{pm.pct.toFixed(0)}%</p>
                          </div>
                          {isOpen ? <ChevronUp size={14} className="text-gray-400 flex-shrink-0" /> : <ChevronDown size={14} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />}
                        </button>
                        {isOpen && (
                          <div className="bg-gray-50/60 dark:bg-gray-800/20 divide-y divide-gray-100 dark:divide-gray-800/40">
                            {pm.cats.map((c) => (
                              <div key={c.catId} className="flex items-center gap-3 pl-10 pr-4 py-2.5">
                                <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: c.catColor + '20' }}>
                                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.catColor }} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="text-sm text-gray-700 dark:text-gray-300 truncate">{c.catName}</span>
                                  {c.myAmount !== c.fullAmount && (
                                    <p className="text-xs text-primary-500 dark:text-primary-400 mt-0.5">
                                      My share: {privacyMode ? '••••' : `$${c.myAmount.toFixed(2)}`}
                                    </p>
                                  )}
                                </div>
                                <div className="text-right flex-shrink-0">
                                  <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{privacyMode ? '••••' : `$${c.fullAmount.toFixed(2)}`}</p>
                                  <p className="text-xs text-gray-400">{c.count} txn{c.count !== 1 ? 's' : ''}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </Card>
            )}

            {recurringData.active.length > 0 && (
              <Card className="p-4 md:col-span-2">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <RefreshCw size={14} className="text-primary-500" />
                      <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Recurring Payments</h3>
                    </div>
                    <p className="text-xs text-gray-400">{recurringData.active.length} active schedule{recurringData.active.length !== 1 ? 's' : ''}</p>
                  </div>
                  <div className="text-right">
                    <AmountDisplay cents={Math.round(recurringData.totalMonthly)} size="lg" />
                    <p className="text-xs text-gray-400 mt-0.5">avg / month</p>
                  </div>
                </div>
                {/* Monthly vs Annual breakdown */}
                <div className="flex gap-2 mb-4">
                  <div className="flex-1 rounded-xl bg-blue-50 dark:bg-blue-900/20 px-3 py-2">
                    <p className="text-[10px] text-blue-500 dark:text-blue-400 font-medium uppercase tracking-wide mb-0.5">Monthly</p>
                    <AmountDisplay cents={Math.round(recurringData.monthlyOnly)} size="sm" />
                    <p className="text-[10px] text-gray-400 mt-0.5">weekly/monthly only</p>
                  </div>
                  <div className="flex-1 rounded-xl bg-amber-50 dark:bg-amber-900/20 px-3 py-2">
                    <p className="text-[10px] text-amber-500 dark:text-amber-400 font-medium uppercase tracking-wide mb-0.5">Annual</p>
                    <AmountDisplay cents={Math.round(recurringData.annualOnly)} size="sm" />
                    <p className="text-[10px] text-gray-400 mt-0.5">quarterly/annual total</p>
                  </div>
                </div>

                {recurringData.byCategory.length > 0 && (
                  <div className="flex items-center gap-4 mb-4">
                    <div className="flex-shrink-0">
                      <ResponsiveContainer width={140} height={140}>
                        <PieChart>
                          <Pie
                            data={recurringData.byCategory.map((c) => ({ name: c.name, value: c.monthly / 100, color: c.color }))}
                            cx="50%" cy="50%" innerRadius={44} outerRadius={66}
                            dataKey="value" paddingAngle={recurringData.byCategory.length > 1 ? 2 : 0} strokeWidth={0}
                          >
                            {recurringData.byCategory.map((c, i) => <Cell key={i} fill={c.color} />)}
                          </Pie>
                          <Tooltip
                            formatter={(v) => [privacyMode ? '••••' : `$${Number(v).toFixed(2)}/mo`, 'Monthly']}
                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)', fontSize: '12px' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex flex-col gap-2 flex-1 min-w-0">
                      {recurringData.byCategory.map((c) => (
                        <div key={c.name} className="flex items-center gap-2 min-w-0">
                          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: c.color }} />
                          <span className="text-xs text-gray-600 dark:text-gray-400 truncate flex-1">{c.name}</span>
                          <span className="text-xs font-medium text-gray-700 dark:text-gray-300 flex-shrink-0">
                            {fmt(Math.round(c.monthly))}
                          </span>
                          <span className="text-xs text-gray-400 flex-shrink-0 w-7 text-right">{c.pct.toFixed(0)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sort + collapse toggle */}
                <div className="flex items-center justify-between mb-2">
                  <div className="flex gap-1">
                    {(['amount', 'category', 'date'] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setRecSort(s)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${recSort === s ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                      >
                        {s === 'amount' ? 'Amount' : s === 'category' ? 'Category' : 'Next date'}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setRecurringListExpanded((v) => !v)}
                    className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  >
                    <span>{recurringListExpanded ? 'Collapse' : `Show ${recurringData.activeWithCat.length}`}</span>
                    {recurringListExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>

                {recurringListExpanded && (
                  <div className="flex flex-col gap-2">
                    {[...recurringData.activeWithCat].sort((a, b) => {
                      if (recSort === 'amount') return toMonthly(b.amount, b.frequency) - toMonthly(a.amount, a.frequency)
                      if (recSort === 'category') return (a.resolvedCategory?.name ?? '').localeCompare(b.resolvedCategory?.name ?? '')
                      return a.next_payment_date.localeCompare(b.next_payment_date)
                    }).map((r) => (
                      <div key={r.id} className="flex items-center gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 px-3 py-2.5">
                        {r.resolvedCategory && (
                          <CategoryIcon icon={r.resolvedCategory.icon} color={r.resolvedCategory.color} size="sm" />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{r.name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs text-gray-400">{FREQ_LABEL[r.frequency] ?? r.frequency}</span>
                            <span className="text-gray-200 dark:text-gray-700">·</span>
                            <span className="text-xs text-gray-400">next {r.next_payment_date}</span>
                            {r.end_date && (
                              <>
                                <span className="text-gray-200 dark:text-gray-700">·</span>
                                <span className="text-xs text-gray-400">ends {r.end_date}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <AmountDisplay cents={r.amount} size="md" />
                          {r.frequency !== 'monthly' && (
                            <p className="text-xs text-gray-400 mt-0.5">{fmt(Math.round(toMonthly(r.amount, r.frequency)))}/mo</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {catSpending.length > 0 && (
              <Card className="md:col-span-2">
                <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Spending by Category</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Tap a category to see its transactions</p>
                </div>

                <div className="flex justify-center pt-5 pb-2">
                  <div className="relative" style={{ width: 160, height: 160 }}>
                    <ResponsiveContainer width={160} height={160}>
                      <PieChart>
                        <Pie
                          data={pieData} cx="50%" cy="50%"
                          innerRadius={50} outerRadius={72}
                          dataKey="value" paddingAngle={pieData.length > 1 ? 2 : 0} strokeWidth={0}
                        >
                          {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                        </Pie>
                        <Tooltip
                          formatter={(v) => [privacyMode ? '••••' : `$${Number(v).toFixed(2)}`, 'Spent']}
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)', fontSize: '12px' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xs text-gray-400">Total</span>
                      <AmountDisplay cents={totalSpend} size="md" />
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
                  {catSpending.map((cs) => {
                    const isOpen = selectedCategoryId === cs.category.id
                    const txns = isOpen ? categoryTransactions : []
                    return (
                      <div key={cs.category.id}>
                        <button
                          onClick={() => setSelectedCategoryId(isOpen ? null : cs.category.id)}
                          className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors text-left"
                        >
                          <CategoryIcon icon={cs.category.icon} color={cs.category.color} size="sm" />
                          <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{cs.category.name}</span>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-xs text-gray-400">{cs.percentage.toFixed(0)}%</span>
                              <AmountDisplay cents={cs.amount} size="md" />
                            </div>
                          </div>
                          {isOpen
                            ? <ChevronUp size={14} className="text-gray-400 dark:text-gray-500 flex-shrink-0" />
                            : <ChevronDown size={14} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
                          }
                        </button>
                        {isOpen && (
                          <div className="bg-gray-50/60 dark:bg-gray-800/20 divide-y divide-gray-100 dark:divide-gray-800/40">
                            {txns.length === 0 ? (
                              <p className="pl-14 pr-4 py-3 text-xs text-gray-400">No transactions this period</p>
                            ) : txns.map((t) => {
                              const tDate = t.transaction_date.split('T')[0]
                              const isPaid = tDate <= todaySGT()
                              return (
                                <div key={t.id} className="flex items-center gap-3 pl-14 pr-4 py-3">
                                  <div className="flex-1 min-w-0">
                                    <div className="flex justify-between gap-2">
                                      <span className="text-sm text-gray-700 dark:text-gray-300 truncate">
                                        {t.description || t.merchant || cs.category.name}
                                      </span>
                                      <AmountDisplay cents={t.amount} size="md" />
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      {isPaid ? (
                                        <span className="text-xs text-gray-400">Paid {format(parseISO(tDate), 'd MMM yyyy')}</span>
                                      ) : (
                                        <span className="text-xs font-medium text-amber-500 dark:text-amber-400">Due {format(parseISO(tDate), 'd MMM yyyy')}</span>
                                      )}
                                      {t.payment_method?.name && (
                                        <span className="text-xs text-gray-400">· {t.payment_method.name}</span>
                                      )}
                                      {t.subcategory?.name && (
                                        <span className="text-xs text-gray-400">· {t.subcategory.name}</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </Card>
            )}
          </div>
        </>
      )}

      {/* ── SAVINGS TAB ──────────────────────────────────────────────────── */}
      {activeTab === 'savings' && (
        <div className="px-5 flex flex-col gap-4 pb-8">

          {/* Savings Balance Card */}
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Current savings balance</p>
                <div className={cn('text-2xl font-bold', currentSavingsBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500')}>
                  {privacyMode ? '••••' : `$${(currentSavingsBalance / 100).toFixed(2)}`}
                </div>
                {currentSavingsBalance < 0 && (
                  <p className="text-xs text-red-400 mt-0.5">Savings overdrawn</p>
                )}
              </div>
              <div className="h-14 w-14 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-center">
                <TrendingUp size={24} className="text-emerald-500" />
              </div>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              {savingsOpeningBalance > 0
                ? `Opening ${privacyMode ? '••••' : `$${(savingsOpeningBalance / 100).toFixed(2)}`} + completed months' savings`
                : 'Based on completed months only · current month excluded'}
            </p>
          </Card>

          {/* Year selector */}
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-800 dark:text-gray-200">Monthly Savings</h2>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 outline-none focus:ring-2 focus:ring-primary-500/50"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          {/* Summary stats — 3 cards */}
          <div className="grid grid-cols-3 gap-2">
            <Card className="p-3">
              <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-1">YTD {selectedYear}</p>
              <div className={cn('text-base font-bold leading-tight', ytdSavings >= 0 ? 'text-emerald-600' : 'text-red-500')}>
                {privacyMode ? '••••' : `${ytdSavings >= 0 ? '+' : ''}$${Math.abs(ytdSavings / 100).toFixed(0)}`}
              </div>
            </Card>
            <Card className="p-3">
              <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-1">Monthly avg</p>
              {monthlyProjection !== null ? (
                <div className="text-base font-bold leading-tight text-emerald-600">
                  {privacyMode ? '••••' : `+$${(monthlyProjection / 100).toFixed(0)}`}
                </div>
              ) : (
                <div className="text-sm text-gray-400 mt-0.5">—</div>
              )}
            </Card>
            <Card className="p-3">
              <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-1">5yr projection</p>
              {fiveYearProjection !== null ? (
                <div className="text-base font-bold leading-tight text-emerald-600">
                  {privacyMode ? '••••' : fmtK(Math.round(fiveYearProjection))}
                </div>
              ) : (
                <div className="text-sm text-gray-400 mt-0.5">—</div>
              )}
            </Card>
          </div>

          {/* Monthly savings table */}
          <Card className="overflow-hidden">
            {/* Table header */}
            <div className="grid grid-cols-3 px-4 py-2 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Month</span>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400 text-right">Projected</span>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400 text-right">Actual</span>
            </div>

            <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
              {savingsDataForYear.map((m) => {
                const proj = monthlyProjection
                const beat = proj !== null && m.hasData && !m.isCurrentMonth && !m.isFuture && m.actual > proj
                return (
                  <div key={m.monthKey} className={cn(m.isCurrentMonth && 'bg-primary-50/40 dark:bg-primary-900/10', m.isFuture && 'opacity-40')}>
                    <div className="grid grid-cols-3 items-center px-4 py-3">
                      <div>
                        <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{m.shortLabel}</span>
                        {m.isCurrentMonth && (
                          <span className="ml-1.5 text-[10px] font-semibold text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/30 px-1.5 py-0.5 rounded-full">Now</span>
                        )}
                      </div>

                      <div className="text-right">
                        {proj !== null && (!m.isPast || m.hasData) ? (
                          <span className="text-sm font-medium text-emerald-600">
                            {privacyMode ? '••••' : `+$${(proj / 100).toFixed(0)}`}
                          </span>
                        ) : (
                          <span className="text-sm text-gray-400">—</span>
                        )}
                      </div>

                      <div className="text-right flex items-center justify-end gap-1">
                        {m.isFuture ? (
                          <span className="text-sm text-gray-300 dark:text-gray-600">—</span>
                        ) : m.hasData ? (
                          <>
                            <span className={cn('text-sm font-medium', m.net >= 0 ? 'text-emerald-600' : 'text-red-500')}>
                              {privacyMode ? '••••' : `${m.net >= 0 ? '+' : ''}$${Math.abs(m.net / 100).toFixed(0)}`}
                            </span>
                            {!m.isCurrentMonth && proj !== null && (
                              beat
                                ? <TrendingUp size={12} className="text-emerald-500 flex-shrink-0" />
                                : <TrendingDown size={12} className="text-red-400 flex-shrink-0" />
                            )}
                            {m.isCurrentMonth && <span className="text-[10px] text-gray-400">so far</span>}
                          </>
                        ) : (
                          <span className="text-sm text-gray-400">—</span>
                        )}
                      </div>
                    </div>

                    {/* Drawdown sub-rows */}
                    {m.drawdownTotal > 0 && (
                      <div className="px-4 pb-2 -mt-1 flex flex-col gap-0.5">
                        {m.drawdownTxs.map((d) => (
                          <div key={d.id} className="flex items-center gap-1.5 text-xs text-orange-600 dark:text-orange-400">
                            <span className="text-orange-400">↳</span>
                            <span>Drawdown: {privacyMode ? '••••' : `-$${(d.amount / 100).toFixed(0)}`}</span>
                            {d.description && <span className="text-gray-400 truncate max-w-[120px]">({d.description})</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>

          {/* Savings Projection chart */}
          {avgMonthlySavings !== null && (
            <Card className="p-4">
              <div className="flex items-start justify-between mb-4 gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Savings Projection</h3>
                  <p className="text-xs text-gray-400 mt-0.5">avg {privacyMode ? '••••' : `$${(avgMonthlySavings / 100).toFixed(0)}`}/mo (positive months)</p>
                </div>
                <div className="flex gap-1 rounded-xl bg-gray-100 dark:bg-gray-800 p-1">
                  {([1, 3, 5, 10] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setProjRange(r)}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-xs font-semibold transition-all',
                        projRange === r ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-50 shadow-sm' : 'text-gray-500 dark:text-gray-400'
                      )}
                    >
                      {r}yr
                    </button>
                  ))}
                </div>
              </div>

              {projectionData.length > 0 && (() => {
                const last = projectionData.at(-1)!
                const total = last.cumulative
                const isPos = total >= 0
                return (
                  <div className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/30 px-4 py-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">Total in {projRange} year{projRange > 1 ? 's' : ''}</p>
                      <p className="text-xs text-emerald-600 dark:text-emerald-500">at current savings rate</p>
                    </div>
                    <span className={cn('text-xl font-bold', isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500')}>
                      {privacyMode ? '••••' : fmtK(Math.round(total * 100))}
                    </span>
                  </div>
                )
              })()}

              {projRange === 1 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={projectionData as any[]} margin={{ top: 10, right: 0, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v >= 0 ? v : `-${Math.abs(v)}`}`} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0]?.payload as { savings: number; cumulative: number; isActual: boolean }
                        return (
                          <div className="bg-white dark:bg-gray-900 rounded-xl p-3 shadow-lg border border-gray-100 dark:border-gray-800">
                            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{label}</p>
                            <p className="text-xs text-gray-500">{d.isActual ? 'Actual' : 'Projected'}: <span className={cn('font-medium', d.savings >= 0 ? 'text-emerald-600' : 'text-red-500')}>{privacyMode ? '••••' : fmtK(Math.round(d.savings * 100))}</span></p>
                            <p className="text-xs text-gray-400 mt-0.5">Running total: {privacyMode ? '••••' : fmtK(Math.round(d.cumulative * 100))}</p>
                          </div>
                        )
                      }}
                    />
                    <Bar dataKey="savings" radius={[4, 4, 0, 0]}>
                      {(projectionData as Array<{ isActual: boolean; savings: number }>).map((entry, i) => (
                        <Cell key={i} fill={entry.savings >= 0 ? (entry.isActual ? '#10b981' : '#6ee7b7') : (entry.isActual ? '#ef4444' : '#fca5a5')} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={projectionData as any[]} margin={{ top: 10, right: 0, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="year" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0]?.payload as { annual: number; cumulative: number }
                        return (
                          <div className="bg-white dark:bg-gray-900 rounded-xl p-3 shadow-lg border border-gray-100 dark:border-gray-800">
                            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</p>
                            <p className="text-xs text-gray-500">Annual: <span className="font-medium text-gray-700 dark:text-gray-300">{privacyMode ? '••••' : fmtK(Math.round(d.annual * 100))}</span></p>
                            <p className="text-xs text-emerald-600 font-medium">Cumulative: {privacyMode ? '••••' : fmtK(Math.round(d.cumulative * 100))}</p>
                          </div>
                        )
                      }}
                    />
                    <Bar dataKey="cumulative" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}

              <div className={cn('mt-4 grid gap-2', projRange === 3 ? 'grid-cols-3' : projRange === 5 ? 'grid-cols-5' : projRange === 10 ? 'grid-cols-5' : 'grid-cols-6')}>
                {(projRange === 1
                  ? (projectionData as Array<{ label: string; cumulative: number }>).filter((_, i) => i % 2 === 1)
                  : projectionData
                ).map((item) => {
                  const key = 'label' in item ? item.label : (item as { year: string }).year
                  const cumulative = item.cumulative
                  return (
                    <div key={key} className="text-center">
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">{key}</p>
                      <p className={cn('text-xs font-medium mt-0.5', cumulative >= 0 ? 'text-emerald-600' : 'text-red-500')}>
                        {privacyMode ? '••' : fmtK(Math.round(cumulative * 100))}
                      </p>
                    </div>
                  )
                })}
              </div>
            </Card>
          )}

          {/* Empty state */}
          {!savingsDataForYear.some((m) => m.hasData) && monthlyProjection === null && (
            <Card className="p-8 text-center">
              <TrendingUp size={32} className="text-gray-300 dark:text-gray-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">No data yet</p>
              <p className="text-xs text-gray-400">Record income and expenses to see your savings here.</p>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
