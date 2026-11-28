import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Target, X, Check, AlertTriangle } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { useAppStore } from '@/store/app'
import { useData } from '@/hooks/useData'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { AmountDisplay } from '@/components/ui/AmountDisplay'
import { CategoryIcon } from '@/components/ui/CategoryIcon'
import { PeriodSelector, periodToRange } from '@/components/ui/PeriodSelector'
import { cn } from '@/lib/utils'
import { format } from 'date-fns'

const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

export function Budget() {
  const { transactions, budgets, categories, recurringExpenses } = useAppStore()
  const { saveCategoryBudget } = useData()

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [editingCat, setEditingCat] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  const { start: monthStart, end: monthEnd } = periodToRange(year, month)
  const selectedDate = new Date(year, month - 1, 1)
  const today = format(now, 'yyyy-MM-dd')

  const isFutureMonth = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1)
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1
  const daysInMonth = new Date(year, month, 0).getDate()
  const daysElapsed = isFutureMonth ? 0 : isCurrentMonth ? now.getDate() : daysInMonth
  const daysRemaining = isCurrentMonth ? daysInMonth - now.getDate() + 1 : 0

  // Paid = transactions with a date that has already passed
  const paidExpenses = useMemo(
    () => transactions.filter((t) => {
      if (t.type !== 'expense') return false
      const d = t.transaction_date.split('T')[0]
      return d >= monthStart && d <= monthEnd && d <= today
    }),
    [transactions, monthStart, monthEnd, today]
  )

  // Upcoming = pre-recorded transactions dated in the future within this month
  const upcomingExpenses = useMemo(
    () => transactions.filter((t) => {
      if (t.type !== 'expense') return false
      const d = t.transaction_date.split('T')[0]
      return d >= monthStart && d <= monthEnd && d > today
    }),
    [transactions, monthStart, monthEnd, today]
  )

  // All month expenses = paid + upcoming (used for category breakdowns)
  const monthExpenses = useMemo(
    () => [...paidExpenses, ...upcomingExpenses],
    [paidExpenses, upcomingExpenses]
  )

  const totalSpent = paidExpenses.reduce((s, t) => s + t.amount, 0)
  const totalUpcoming = upcomingExpenses.reduce((s, t) => s + t.amount, 0)
  const totalCommitted = totalSpent + totalUpcoming

  // Projection is based on past spending pace only
  const projectedSpend = daysElapsed > 0 ? (totalSpent / daysElapsed) * daysInMonth : 0

  // Per-category paid amounts
  const paidByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of paidExpenses) {
      if (t.category_id) map.set(t.category_id, (map.get(t.category_id) ?? 0) + t.amount)
    }
    return map
  }, [paidExpenses])

  // Per-category upcoming amounts (pre-recorded future transactions)
  const upcomingByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of upcomingExpenses) {
      if (t.category_id) map.set(t.category_id, (map.get(t.category_id) ?? 0) + t.amount)
    }
    return map
  }, [upcomingExpenses])

  // Keep spendByCat as the combined committed total for compatibility
  const spendByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of monthExpenses) {
      if (t.category_id) map.set(t.category_id, (map.get(t.category_id) ?? 0) + t.amount)
    }
    return map
  }, [monthExpenses])

  // Category budgets for this month
  const catBudgetMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const b of budgets) {
      if (b.category_id && b.period === 'monthly' && b.year === year && b.month === month) {
        map.set(b.category_id, b.amount)
      }
    }
    return map
  }, [budgets, year, month])

  // Auto-carry previous month's budgets to this month if none exist yet.
  // Strips the previous month's Q/A bump and re-adds this month's Q/A so the
  // carried amount reflects the correct base + Q/A for the new month.
  useEffect(() => {
    if (catBudgetMap.size > 0) return // already has budgets
    const prevM = month === 1 ? 12 : month - 1
    const prevY = month === 1 ? year - 1 : year
    const prevBudgets = budgets.filter(
      (b) => b.category_id && b.period === 'monthly' && b.year === prevY && b.month === prevM
    )
    if (prevBudgets.length === 0) return
    for (const b of prevBudgets) {
      const prevQA = computeQAForCatMonth(b.category_id!, prevY, prevM)
      const base = b.amount - prevQA  // remove last month's Q/A bump to get the base
      const currQA = computeQAForCatMonth(b.category_id!, year, month)
      saveCategoryBudget(year, month, b.category_id!, base + currQA)
    }
  }, [year, month]) // eslint-disable-line react-hooks/exhaustive-deps

  // IDs of recurring expenses already recorded as transactions this month (paid or upcoming)
  const recordedRecurringIds = useMemo(() => {
    const ids = new Set<string>()
    for (const t of monthExpenses) {
      if (t.recurring_expense_id) ids.add(t.recurring_expense_id)
    }
    return ids
  }, [monthExpenses])

  // Advance a YYYY-MM-DD date string forward by freqMonths calendar months
  const advanceMonths = (date: string, freqMonths: number): string => {
    const [y, mo, d] = date.split('-').map(Number)
    let newM = mo + freqMonths
    let newY = y
    while (newM > 12) { newM -= 12; newY++ }
    const maxDay = new Date(newY, newM, 0).getDate()
    return `${newY}-${String(newM).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`
  }

  // Compute total quarterly/annual recurring amount due for a category in a given month.
  // Advances next_payment_date by the frequency until it reaches that month, so future
  // occurrences are correctly detected even when next_payment_date is in a past quarter.
  const computeQAForCatMonth = useCallback((catId: string, y: number, m: number): number => {
    const mStart = `${y}-${String(m).padStart(2, '0')}-01`
    const mEnd = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
    let total = 0
    for (const r of recurringExpenses) {
      if (!r.is_active || r.category_id !== catId) continue
      if (r.frequency !== 'quarterly' && r.frequency !== 'annual') continue
      const freqMonths = r.frequency === 'quarterly' ? 3 : 12
      let d = r.next_payment_date
      while (d < mStart) d = advanceMonths(d, freqMonths)
      if (d <= mEnd) total += r.amount
    }
    return total
  }, [recurringExpenses])

  // Only quarterly/annual recurring due this month get added to the budget.
  // Weekly/biweekly/monthly recurrings are already factored into the base budget.
  // Uses date-advancement so future occurrences are found even if next_payment_date
  // is still pointing at an earlier quarter/year.
  const recurringDueByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of recurringExpenses) {
      if (!r.is_active) continue
      if (r.frequency !== 'quarterly' && r.frequency !== 'annual') continue
      if (recordedRecurringIds.has(r.id)) continue // already shows as upcoming transaction
      const freqMonths = r.frequency === 'quarterly' ? 3 : 12
      // Advance next_payment_date to the first occurrence that reaches or passes monthStart
      let d = r.next_payment_date
      while (d < monthStart) d = advanceMonths(d, freqMonths)
      if (d <= monthEnd) {
        map.set(r.category_id, (map.get(r.category_id) ?? 0) + r.amount)
      }
    }
    return map
  }, [recurringExpenses, monthStart, monthEnd, recordedRecurringIds])

  // Categories to display: has a budget OR has spending OR has a recurring due this month
  const displayCategories = useMemo(() => {
    const ids = new Set([...catBudgetMap.keys(), ...spendByCat.keys(), ...recurringDueByCat.keys()])
    return categories
      .filter((c) => ids.has(c.id) && c.transaction_type === 'expense')
      .map((c) => {
        const baseBudget = catBudgetMap.get(c.id) ?? null
        const recurringDue = recurringDueByCat.get(c.id) ?? 0
        const paid = paidByCat.get(c.id) ?? 0
        const upcoming = upcomingByCat.get(c.id) ?? 0
        const committed = paid + upcoming
        // Effective budget = stored budget + unrecorded recurring due this month
        const effectiveBudget = baseBudget !== null
          ? baseBudget + recurringDue
          : recurringDue > 0 ? recurringDue : null
        return {
          ...c,
          spent: committed,       // "spent" = committed (paid + upcoming) for bar calculations
          paid,                   // already paid portion
          upcoming,               // pre-recorded upcoming portion
          budgeted: effectiveBudget,
          baseBudget,
          recurringDue,
        }
      })
      .sort((a, b) => {
        const aOver = a.budgeted !== null && a.spent > a.budgeted
        const bOver = b.budgeted !== null && b.spent > b.budgeted
        if (aOver !== bOver) return aOver ? -1 : 1
        return b.spent - a.spent
      })
  }, [categories, catBudgetMap, spendByCat, paidByCat, upcomingByCat, recurringDueByCat])

  // Totals — sum effective budgets; use committed (paid + upcoming) for progress
  const totalBudgeted = displayCategories.reduce((s, c) => s + (c.budgeted ?? 0), 0)
  const budgetedCatSpend = displayCategories
    .filter((c) => c.budgeted !== null)
    .reduce((s, c) => s + c.spent, 0)
  const unbudgetedSpend = totalCommitted - budgetedCatSpend
  const overspentCats = displayCategories.filter((c) => c.budgeted !== null && c.spent > c.budgeted)
  const overallCommittedPct = totalBudgeted > 0 ? (totalCommitted / totalBudgeted) * 100 : 0
  const overallPaidPct = totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0
  // Colour based on committed (paid + upcoming)
  const overallBarColor = overallCommittedPct >= 100 ? 'bg-red-500' : overallCommittedPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
  const overallStatusColor = overallCommittedPct >= 100 ? 'text-red-500' : overallCommittedPct >= 75 ? 'text-amber-500' : 'text-emerald-600'

  const startEdit = (catId: string, current: number | null) => {
    setEditingCat(catId)
    setEditValue(current !== null ? (current / 100).toFixed(2) : '')
  }

  const saveEdit = async (catId: string) => {
    const amount = Math.round(parseFloat(editValue) * 100)
    if (amount <= 0) { setEditingCat(null); setEditValue(''); return }

    const oldAmount = catBudgetMap.get(catId) ?? null
    // The amount saved for the current month is what the user typed (the base for this month).
    // For cascade, derive the base by removing this month's Q/A — that way each future month
    // gets base + its own Q/A, not the current month's Q/A.
    const currentQA = computeQAForCatMonth(catId, year, month)
    const newBase = amount - currentQA  // may be 0 if no Q/A due this month
    // Derive old base the same way (handles both pre-change base-only and post-change base+Q/A)
    const oldBase = oldAmount !== null ? oldAmount - currentQA : null

    await saveCategoryBudget(year, month, catId, amount)

    // Cascade forward: for each future month store base + Q/A due in that month.
    // Stop when we hit a month the user has manually customised.
    let y = year, m = month
    for (let i = 0; i < 12; i++) {
      m += 1
      if (m > 12) { m = 1; y += 1 }
      const qa = computeQAForCatMonth(catId, y, m)
      const newStored = newBase + qa
      const future = budgets.find(
        (b) => b.category_id === catId && b.period === 'monthly' && b.year === y && b.month === m
      )
      if (future === undefined) {
        await saveCategoryBudget(y, m, catId, newStored)
      } else {
        // Auto-carried if stored amount matches either the old base (pre-change, base-only stored)
        // or the old base + Q/A for that month (post-change, effective stored).
        const oldBaseForMonth = oldBase !== null ? oldBase + qa : null
        const isAutoCarried =
          future.amount === (oldBase ?? -1) ||           // pre-change: base only
          future.amount === (oldBaseForMonth ?? -1)      // post-change: base + Q/A
        if (isAutoCarried) {
          await saveCategoryBudget(y, m, catId, newStored)
        } else {
          break
        }
      }
    }

    setEditingCat(null)
    setEditValue('')
  }

  const cancelEdit = () => {
    setEditingCat(null)
    setEditValue('')
  }

  // Year overview: sum of category budgets per month
  const yearChartData = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const m = i + 1
      const { start: s, end: e } = periodToRange(year, m)
      const monthBudget = budgets
        .filter((b) => b.category_id && b.period === 'monthly' && b.year === year && b.month === m)
        .reduce((sum, b) => sum + b.amount, 0)
      const spent = transactions
        .filter((t) => t.type === 'expense' && t.transaction_date.split('T')[0] >= s && t.transaction_date.split('T')[0] <= e && t.transaction_date.split('T')[0] <= today)
        .reduce((sum, t) => sum + t.amount, 0)
      const spentDollars = spent / 100
      const budgetDollars = monthBudget > 0 ? monthBudget / 100 : null
      return {
        month: MONTH_SHORT[i],
        withinBudget: budgetDollars !== null ? Math.min(spentDollars, budgetDollars) : 0,
        overspend: budgetDollars !== null ? Math.max(0, spentDollars - budgetDollars) : 0,
        noBudget: budgetDollars === null ? spentDollars : 0,
        budgetAmt: budgetDollars ?? 0,
        totalSpent: spentDollars,
        hasBudget: budgetDollars !== null,
      }
    }).filter((d) => d.withinBudget > 0 || d.overspend > 0 || d.noBudget > 0)
  }, [budgets, transactions, year])

  const overspentMonths = yearChartData.filter((d) => d.overspend > 0).length

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <PageHeader title="Budget" subtitle={format(selectedDate, 'MMMM yyyy')} />

      <PeriodSelector
        transactions={transactions}
        year={year}
        month={month}
        onChange={(y, m) => { setYear(y); setMonth(m); setEditingCat(null) }}
      />

      <div className="px-5 flex flex-col gap-4 pb-8 md:grid md:grid-cols-2 md:items-start">

        {/* ── Left column: Overview + Year Chart ── */}
        <div className="flex flex-col gap-4">

          {/* Monthly Overview — shown first */}
          <Card className="p-4">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              {format(selectedDate, 'MMMM yyyy')} Overview
            </h3>

            {totalBudgeted > 0 ? (
              <>
                <div className="mb-3">
                  <div className="flex justify-between mb-1.5 text-xs text-gray-500">
                    <span>Committed</span>
                    <div className="flex items-center gap-1">
                      <AmountDisplay cents={totalCommitted} size="sm" />
                      <span>/</span>
                      <AmountDisplay cents={totalBudgeted} size="sm" color="muted" />
                    </div>
                  </div>
                  {/* Two-segment bar: paid (solid) + upcoming (lighter) */}
                  <div className="h-2.5 w-full rounded-full bg-gray-100 dark:bg-gray-800 relative overflow-hidden">
                    <div
                      className={cn('absolute left-0 top-0 h-2.5 transition-all', overallBarColor)}
                      style={{ width: `${Math.min(100, overallPaidPct)}%` }}
                    />
                    <div
                      className="absolute top-0 h-2.5 bg-violet-300 dark:bg-violet-600 transition-all"
                      style={{ left: `${Math.min(100, overallPaidPct)}%`, width: `${Math.min(100 - Math.min(100, overallPaidPct), overallCommittedPct - overallPaidPct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-1.5">
                    <span className={cn('text-xs font-medium', overallStatusColor)}>
                      {overallCommittedPct >= 100 ? `${(overallCommittedPct - 100).toFixed(0)}% over budget` : `${overallCommittedPct.toFixed(0)}% committed`}
                    </span>
                    {totalBudgeted > totalCommitted ? (
                      <span className="text-xs text-gray-400">
                        <AmountDisplay cents={totalBudgeted - totalCommitted} size="sm" color="muted" /> left
                      </span>
                    ) : (
                      <span className="text-xs text-red-400">Over budget</span>
                    )}
                  </div>
                  {totalUpcoming > 0 && (
                    <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-400">
                      <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-emerald-500" /> Paid <AmountDisplay cents={totalSpent} size="sm" color="muted" /></span>
                      <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-violet-300 dark:bg-violet-600" /> Upcoming <AmountDisplay cents={totalUpcoming} size="sm" color="muted" /></span>
                    </div>
                  )}
                </div>

                {overspentCats.length > 0 && (
                  <div className="mb-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800/30 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 mb-1">
                      <AlertTriangle size={12} className="text-red-500" />
                      <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                        {overspentCats.length} categor{overspentCats.length > 1 ? 'ies' : 'y'} over budget
                      </p>
                    </div>
                    {overspentCats.map((c) => (
                      <p key={c.id} className="text-xs text-red-500 ml-4">
                        {c.name}: over by ${((c.spent - c.budgeted!) / 100).toFixed(2)}
                      </p>
                    ))}
                  </div>
                )}

                {unbudgetedSpend > 0 && (
                  <div className="mb-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/30 px-3 py-2 flex items-center justify-between">
                    <p className="text-xs text-amber-700 dark:text-amber-400">Unbudgeted spend</p>
                    <AmountDisplay cents={unbudgetedSpend} size="sm" />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3">
                    <p className="text-xs text-gray-500 mb-1">Days Remaining</p>
                    <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{daysRemaining}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3">
                    <p className="text-xs text-gray-500 mb-1">Projected (est.)</p>
                    <AmountDisplay cents={Math.round(projectedSpend)} size="lg" />
                    <p className="text-[10px] text-gray-400 mt-0.5">At current pace</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">No category budgets set</p>
                <p className="text-xs text-gray-400">Set budgets per category on the right to see your overall progress here.</p>
                {totalSpent > 0 && (
                  <div className="mt-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3">
                    <p className="text-xs text-gray-500 mb-1">Spent this month</p>
                    <AmountDisplay cents={totalSpent} size="lg" />
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Year Overview Chart */}
          {yearChartData.length > 0 && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  {year} Overview
                </h3>
                {overspentMonths > 0 && (
                  <span className="text-xs font-semibold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">
                    {overspentMonths} month{overspentMonths > 1 ? 's' : ''} over budget
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4 mt-2 mb-4">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-sm bg-emerald-500" />
                  <span className="text-xs text-gray-500">Within budget</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-sm bg-red-500" />
                  <span className="text-xs text-gray-500">Over budget</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-sm bg-gray-300 dark:bg-gray-600" />
                  <span className="text-xs text-gray-500">No budget</span>
                </div>
              </div>

              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={yearChartData} barCategoryGap="25%" margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      const d = payload[0]?.payload
                      if (!d) return null
                      return (
                        <div className="bg-white dark:bg-gray-900 rounded-xl p-3 shadow-lg border border-gray-100 dark:border-gray-800">
                          <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</p>
                          {d.hasBudget ? (
                            <>
                              <p className="text-xs text-gray-500">Budget: <span className="font-medium text-gray-700 dark:text-gray-300">${d.budgetAmt.toFixed(0)}</span></p>
                              <p className={`text-xs ${d.overspend > 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                                Spent: <span className="font-medium">${d.totalSpent.toFixed(0)}</span>
                              </p>
                              {d.overspend > 0 && (
                                <p className="text-xs text-red-500 font-medium">Over by: ${d.overspend.toFixed(0)}</p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-gray-500">Spent: <span className="font-medium text-gray-700 dark:text-gray-300">${d.totalSpent.toFixed(0)}</span></p>
                          )}
                        </div>
                      )
                    }}
                  />
                  <Bar dataKey="noBudget" stackId="a" fill="#d1d5db" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="withinBudget" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="overspend" stackId="a" fill="#ef4444" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}
        </div>

        {/* ── Right column: Category Budgets ── */}
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Category Budgets</h3>
            <span className="text-xs text-gray-400">{format(selectedDate, 'MMM yyyy')}</span>
          </div>

          {displayCategories.length === 0 ? (
            <div className="text-center py-10 px-6">
              <div className="w-12 h-12 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mx-auto mb-3">
                <Target size={22} className="text-primary-500" />
              </div>
              <p className="text-gray-600 dark:text-gray-400 text-sm font-medium mb-1">No budgets set</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">
                Start spending or set category budgets below
              </p>
              <p className="text-xs text-gray-400">
                Tap <span className="font-medium text-primary-500">+ Set budget</span> next to any category below
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
              {displayCategories.map((cat) => {
                const pct = cat.budgeted ? (cat.spent / cat.budgeted) * 100 : null
                const isOver = pct !== null && pct >= 100
                const isWarn = pct !== null && pct >= 75 && pct < 100
                const barColor = isOver ? 'bg-red-500' : isWarn ? 'bg-amber-500' : 'bg-emerald-500'
                const isEditing = editingCat === cat.id

                return (
                  <div key={cat.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{cat.name}</span>
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">$</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(cat.id); if (e.key === 'Escape') cancelEdit() }}
                                  placeholder="0.00"
                                  autoFocus
                                  className="w-24 rounded-lg bg-gray-50 dark:bg-gray-800 pl-5 pr-2 py-1 text-sm text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
                                />
                              </div>
                              <button
                                onClick={() => saveEdit(cat.id)}
                                disabled={!editValue || parseFloat(editValue) <= 0}
                                className="rounded-lg bg-primary-600 text-white p-1 disabled:opacity-40"
                              >
                                <Check size={12} />
                              </button>
                              <button onClick={cancelEdit} className="rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 p-1">
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => startEdit(cat.id, cat.baseBudget)}
                              className={cn(
                                'flex items-center gap-1 text-xs flex-shrink-0',
                                cat.baseBudget !== null
                                  ? 'text-gray-500 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-400'
                                  : 'text-primary-600 dark:text-primary-400 font-medium'
                              )}
                            >
                              {cat.baseBudget !== null ? (
                                <>
                                  <Pencil size={10} />
                                  ${(cat.baseBudget / 100).toFixed(0)}
                                </>
                              ) : cat.recurringDue > 0 ? (
                                <span className="text-gray-400 text-[10px]">recurring only</span>
                              ) : (
                                <>
                                  <Plus size={10} />
                                  Set budget
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {/* Recurring addition badge */}
                        {cat.recurringDue > 0 && (
                          <p className="text-[10px] text-violet-500 dark:text-violet-400 mb-1">
                            ↻ +${(cat.recurringDue / 100).toFixed(0)} recurring due this month
                            {cat.baseBudget !== null && ` (base $${(cat.baseBudget / 100).toFixed(0)})`}
                          </p>
                        )}

                        {/* Upcoming pre-recorded badge */}
                        {cat.upcoming > 0 && (
                          <p className="text-[10px] text-violet-400 dark:text-violet-500 mb-1">
                            ↑ ${(cat.upcoming / 100).toFixed(0)} upcoming (not yet paid)
                          </p>
                        )}

                        <div className="flex items-center gap-2">
                          {/* Two-segment bar: paid (solid) + upcoming (lighter) */}
                          <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 relative overflow-hidden">
                            {pct !== null && cat.budgeted !== null && (() => {
                              const paidPct = (cat.paid / cat.budgeted) * 100
                              const upcomingPct = (cat.upcoming / cat.budgeted) * 100
                              return (
                                <>
                                  <div
                                    className={cn('absolute left-0 top-0 h-1.5 transition-all', barColor)}
                                    style={{ width: `${Math.min(100, paidPct)}%` }}
                                  />
                                  <div
                                    className="absolute top-0 h-1.5 bg-violet-300 dark:bg-violet-600 transition-all"
                                    style={{ left: `${Math.min(100, paidPct)}%`, width: `${Math.min(100 - Math.min(100, paidPct), upcomingPct)}%` }}
                                  />
                                </>
                              )
                            })()}
                          </div>
                          <div className="text-right flex-shrink-0">
                            {cat.budgeted !== null ? (
                              <span className={cn('text-xs font-medium', isOver ? 'text-red-500' : isWarn ? 'text-amber-500' : 'text-gray-500 dark:text-gray-400')}>
                                ${(cat.spent / 100).toFixed(0)} / ${(cat.budgeted / 100).toFixed(0)}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">${(cat.spent / 100).toFixed(0)} spent</span>
                            )}
                          </div>
                        </div>

                        {isOver && (
                          <p className="text-[10px] text-red-500 mt-0.5">
                            Over by ${((cat.spent - cat.budgeted!) / 100).toFixed(2)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Add budget for other expense categories only — excludes income and investment */}
          {categories.filter((c) => c.transaction_type === 'expense' && !catBudgetMap.has(c.id) && !spendByCat.has(c.id) && !recurringDueByCat.has(c.id)).length > 0 && (
            <div className="border-t border-gray-100 dark:border-gray-800 px-4 py-3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Other categories</p>
              <div className="flex flex-wrap gap-2">
                {categories
                  .filter((c) => c.transaction_type === 'expense' && !catBudgetMap.has(c.id) && !spendByCat.has(c.id) && !recurringDueByCat.has(c.id))
                  .map((c) => (
                    editingCat === c.id ? (
                      <div key={c.id} className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-700 dark:text-gray-300 font-medium">{c.name}</span>
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">$</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(c.id); if (e.key === 'Escape') cancelEdit() }}
                            placeholder="0.00"
                            autoFocus
                            className="w-20 rounded-lg bg-gray-50 dark:bg-gray-800 pl-5 pr-2 py-1 text-xs text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
                          />
                        </div>
                        <button onClick={() => saveEdit(c.id)} disabled={!editValue || parseFloat(editValue) <= 0} className="rounded-lg bg-primary-600 text-white p-1 disabled:opacity-40">
                          <Check size={10} />
                        </button>
                        <button onClick={cancelEdit} className="rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 p-1">
                          <X size={10} />
                        </button>
                      </div>
                    ) : (
                      <button
                        key={c.id}
                        onClick={() => startEdit(c.id, null)}
                        className="flex items-center gap-1 rounded-xl bg-gray-100 dark:bg-gray-800 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                      >
                        <Plus size={10} />
                        {c.name}
                      </button>
                    )
                  ))}
              </div>
            </div>
          )}
        </Card>

      </div>
    </div>
  )
}
