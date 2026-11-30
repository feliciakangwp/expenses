import { useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Target, X, Check, AlertTriangle, Copy } from 'lucide-react'
import { BarChart, Bar, Cell, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { useAppStore } from '@/store/app'
import { useData } from '@/hooks/useData'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { AmountDisplay } from '@/components/ui/AmountDisplay'
import { Button } from '@/components/ui/Button'
import { CategoryIcon } from '@/components/ui/CategoryIcon'
import { PeriodSelector, periodToRange } from '@/components/ui/PeriodSelector'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/ui/Toast'
import { format } from 'date-fns'

const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

const advanceMonths = (date: string, n: number): string => {
  const [y, mo, d] = date.split('-').map(Number)
  let newM = mo + n, newY = y
  while (newM > 12) { newM -= 12; newY++ }
  const maxDay = new Date(newY, newM, 0).getDate()
  return `${newY}-${String(newM).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`
}

const retreatMonths = (date: string, n: number): string => {
  const [y, mo, d] = date.split('-').map(Number)
  let newM = mo - n, newY = y
  while (newM <= 0) { newM += 12; newY-- }
  const maxDay = new Date(newY, newM, 0).getDate()
  return `${newY}-${String(newM).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`
}

export function Budget() {
  const { transactions, budgets, categories, recurringExpenses } = useAppStore()
  const { saveCategoryBudget, deleteCategoryBudget } = useData()
  const { toast } = useToast()

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [editingCat, setEditingCat] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [copying, setCopying] = useState(false)

  const { start: monthStart, end: monthEnd } = periodToRange(year, month)
  const selectedDate = new Date(year, month - 1, 1)
  const today = now.toISOString().split('T')[0]
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1
  // Never count transactions dated in the future — cap at today
  const spendCutoff = today < monthEnd ? today : monthEnd

  const daysInMonth = new Date(year, month, 0).getDate()
  const daysElapsed = isCurrentMonth ? now.getDate() : daysInMonth
  const daysRemaining = isCurrentMonth ? daysInMonth - now.getDate() + 1 : 0

  const monthExpenses = useMemo(
    () => transactions.filter((t) => {
      if (t.type !== 'expense') return false
      const d = t.transaction_date.split('T')[0]
      return d >= monthStart && d <= spendCutoff
    }),
    [transactions, monthStart, spendCutoff]
  )

  const totalSpent = monthExpenses.reduce((s, t) => s + t.amount, 0)
  const projectedSpend = daysElapsed > 0 ? (totalSpent / daysElapsed) * daysInMonth : 0

  const spendByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of monthExpenses) {
      if (t.category_id) map.set(t.category_id, (map.get(t.category_id) ?? 0) + t.amount)
    }
    return map
  }, [monthExpenses])

  const catBudgetMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const b of budgets) {
      if (b.category_id && b.period === 'monthly' && b.year === year && b.month === month) {
        map.set(b.category_id, b.amount)
      }
    }
    return map
  }, [budgets, year, month])

  // Auto-detect recurring payments due in viewed month (all frequencies, bidirectional)
  const recurringDueByCat = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of recurringExpenses) {
      if (!r.is_active) continue
      if (r.frequency === 'weekly' || r.frequency === 'biweekly') {
        const freqMs = (r.frequency === 'weekly' ? 7 : 14) * 86400000
        let d = new Date(r.next_payment_date + 'T00:00:00')
        const start = new Date(monthStart + 'T00:00:00')
        const end = new Date(monthEnd + 'T23:59:59')
        while (d > end) d = new Date(d.getTime() - freqMs)
        while (d >= start) d = new Date(d.getTime() - freqMs)
        d = new Date(d.getTime() + freqMs)
        let count = 0
        while (d <= end) { count++; d = new Date(d.getTime() + freqMs) }
        if (count > 0) map.set(r.category_id, (map.get(r.category_id) ?? 0) + count * r.amount)
      } else {
        const freqM = r.frequency === 'monthly' ? 1 : r.frequency === 'quarterly' ? 3 : 12
        let d = r.next_payment_date
        while (d > monthEnd) d = retreatMonths(d, freqM)
        while (d >= monthStart) d = retreatMonths(d, freqM)
        d = advanceMonths(d, freqM)
        if (d <= monthEnd) map.set(r.category_id, (map.get(r.category_id) ?? 0) + r.amount)
      }
    }
    return map
  }, [recurringExpenses, monthStart, monthEnd])

  // Auto-carry base budgets from previous month when none exist for this month
  useEffect(() => {
    if (catBudgetMap.size > 0) return
    const prevM = month === 1 ? 12 : month - 1
    const prevY = month === 1 ? year - 1 : year
    const prevBudgets = budgets.filter(
      (b) => b.category_id && b.period === 'monthly' && b.year === prevY && b.month === prevM
    )
    if (prevBudgets.length === 0) return
    for (const b of prevBudgets) {
      saveCategoryBudget(year, month, b.category_id!, b.amount)
    }
  }, [year, month]) // eslint-disable-line react-hooks/exhaustive-deps

  // Effective budget = stored base + recurring due this month
  const displayCategories = useMemo(() => {
    const ids = new Set([...catBudgetMap.keys(), ...spendByCat.keys(), ...recurringDueByCat.keys()])
    return categories
      .filter((c) => ids.has(c.id))
      .map((c) => {
        const baseBudget = catBudgetMap.get(c.id) ?? null
        const recurringDue = recurringDueByCat.get(c.id) ?? 0
        const effectiveBudget = baseBudget !== null
          ? baseBudget + recurringDue
          : recurringDue > 0 ? recurringDue : null
        return {
          ...c,
          spent: spendByCat.get(c.id) ?? 0,
          baseBudget,
          recurringDue,
          budgeted: effectiveBudget,
        }
      })
      .sort((a, b) => {
        const aOver = a.budgeted !== null && a.spent > a.budgeted
        const bOver = b.budgeted !== null && b.spent > b.budgeted
        if (aOver !== bOver) return aOver ? -1 : 1
        return b.spent - a.spent
      })
  }, [categories, catBudgetMap, spendByCat, recurringDueByCat])

  const totalBudgeted = displayCategories.reduce((s, c) => s + (c.budgeted ?? 0), 0)
  const budgetedCatSpend = displayCategories
    .filter((c) => c.budgeted !== null)
    .reduce((s, c) => s + c.spent, 0)
  const unbudgetedSpend = totalSpent - budgetedCatSpend
  // Categories with no budget but spending are treated as budget=$0 → fully over
  const overspentCats = displayCategories.filter((c) =>
    (c.budgeted !== null && c.spent > c.budgeted) ||
    (c.budgeted === null && c.spent > 0)
  )
  const overallPct = totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0
  const overallBarColor = overallPct >= 100 ? 'bg-red-500' : overallPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
  const overallStatusColor = overallPct >= 100 ? 'text-red-500' : overallPct >= 75 ? 'text-amber-500' : 'text-emerald-600'

  const startEdit = (catId: string, currentBase: number | null) => {
    setEditingCat(catId)
    setEditValue(currentBase !== null ? (currentBase / 100).toFixed(2) : '')
  }

  const saveEdit = async (catId: string) => {
    const parsed = parseFloat(editValue)
    if (isNaN(parsed) || parsed < 0) { setEditingCat(null); setEditValue(''); return }
    const amount = Math.round(parsed * 100)

    const oldAmount = catBudgetMap.get(catId) ?? null

    if (amount === 0) {
      // 0 means clear base — delete this month and cascade-delete forward
      await deleteCategoryBudget(year, month, catId)
      let y = year, m = month
      for (let i = 0; i < 12; i++) {
        m += 1
        if (m > 12) { m = 1; y += 1 }
        const future = budgets.find(
          (b) => b.category_id === catId && b.period === 'monthly' && b.year === y && b.month === m
        )
        if (future === undefined) break
        if (future.amount === (oldAmount ?? -1)) {
          await deleteCategoryBudget(y, m, catId)
        } else {
          break
        }
      }
    } else {
      await saveCategoryBudget(year, month, catId, amount)
      // Cascade: propagate base amount to future months that haven't been manually customised
      let y = year, m = month
      for (let i = 0; i < 12; i++) {
        m += 1
        if (m > 12) { m = 1; y += 1 }
        const future = budgets.find(
          (b) => b.category_id === catId && b.period === 'monthly' && b.year === y && b.month === m
        )
        if (future === undefined) {
          await saveCategoryBudget(y, m, catId, amount)
        } else if (future.amount === (oldAmount ?? -1)) {
          await saveCategoryBudget(y, m, catId, amount)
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

  const copyToNextMonth = async () => {
    if (catBudgetMap.size === 0) return
    setCopying(true)
    const nextM = month === 12 ? 1 : month + 1
    const nextY = month === 12 ? year + 1 : year
    try {
      await Promise.all(
        Array.from(catBudgetMap.entries()).map(([catId, amount]) =>
          saveCategoryBudget(nextY, nextM, catId, amount)
        )
      )
      toast(`Budgets copied to ${format(new Date(nextY, nextM - 1, 1), 'MMMM yyyy')}`, { type: 'success' })
    } finally {
      setCopying(false)
    }
  }

  const categoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories])

  const yearChartData = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const m = i + 1
      const { start: s, end: e } = periodToRange(year, m)

      // For the currently displayed month use the overview's already-correct totals
      // (avoids any orphaned budget rows inflating the chart vs the overview)
      if (m === month) {
        const spentDollars = totalSpent / 100
        const budgetDollars = totalBudgeted > 0 ? totalBudgeted / 100 : null
        return {
          month: MONTH_SHORT[i],
          overspend: budgetDollars !== null ? Math.max(0, spentDollars - budgetDollars) : 0,
          noBudget: budgetDollars === null ? spentDollars : 0,
          budgetAmt: budgetDollars ?? 0,
          totalSpent: spentDollars,
          hasBudget: budgetDollars !== null,
        }
      }

      // Base budgets — only count categories that still exist
      const baseBudget = budgets
        .filter((b) => b.category_id && categoryIds.has(b.category_id) && b.period === 'monthly' && b.year === year && b.month === m)
        .reduce((sum, b) => sum + b.amount, 0)

      // Recurring amounts due in this month (same bidirectional detection as the view)
      let recurringBudget = 0
      for (const r of recurringExpenses) {
        if (!r.is_active) continue
        if (!categoryIds.has(r.category_id)) continue
        if (r.frequency === 'weekly' || r.frequency === 'biweekly') {
          const freqMs = (r.frequency === 'weekly' ? 7 : 14) * 86400000
          let d = new Date(r.next_payment_date + 'T00:00:00')
          const start = new Date(s + 'T00:00:00')
          const end = new Date(e + 'T23:59:59')
          while (d > end) d = new Date(d.getTime() - freqMs)
          while (d >= start) d = new Date(d.getTime() - freqMs)
          d = new Date(d.getTime() + freqMs)
          let count = 0
          while (d <= end) { count++; d = new Date(d.getTime() + freqMs) }
          recurringBudget += count * r.amount
        } else {
          const freqM = r.frequency === 'monthly' ? 1 : r.frequency === 'quarterly' ? 3 : 12
          let d = r.next_payment_date
          while (d > e) d = retreatMonths(d, freqM)
          while (d >= s) d = retreatMonths(d, freqM)
          d = advanceMonths(d, freqM)
          if (d <= e) recurringBudget += r.amount
        }
      }

      const monthBudget = baseBudget + recurringBudget
      const cutoff = today < e ? today : e
      const spent = transactions
        .filter((t) => t.type === 'expense' && t.transaction_date.split('T')[0] >= s && t.transaction_date.split('T')[0] <= cutoff)
        .reduce((sum, t) => sum + t.amount, 0)
      const spentDollars = spent / 100
      const budgetDollars = monthBudget > 0 ? monthBudget / 100 : null
      return {
        month: MONTH_SHORT[i],
        overspend: budgetDollars !== null ? Math.max(0, spentDollars - budgetDollars) : 0,
        noBudget: budgetDollars === null ? spentDollars : 0,
        budgetAmt: budgetDollars ?? 0,
        totalSpent: spentDollars,
        hasBudget: budgetDollars !== null,
      }
    }).filter((d) => d.totalSpent > 0 || d.budgetAmt > 0)
  }, [budgets, recurringExpenses, transactions, year, today, month, totalBudgeted, totalSpent, categoryIds])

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

        {/* ── Left column on desktop: Overview + Year Chart ── */}
        <div className="flex flex-col gap-4">

        {/* Overall Summary */}
        <Card className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                {format(selectedDate, 'MMMM yyyy')} Overview
              </h3>
              {catBudgetMap.size > 0 && (
                <button
                  onClick={copyToNextMonth}
                  disabled={copying}
                  className="flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 font-medium disabled:opacity-50"
                >
                  <Copy size={11} />
                  {copying ? 'Copying…' : `Copy to ${format(new Date(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1), 'MMM')}`}
                </button>
              )}
            </div>

            {totalBudgeted > 0 ? (
              <>
                <div className="mb-3">
                  <div className="flex justify-between mb-1.5 text-xs text-gray-500">
                    <span>Total spent</span>
                    <div className="flex items-center gap-1">
                      <AmountDisplay cents={totalSpent} size="sm" />
                      <span>/</span>
                      <AmountDisplay cents={totalBudgeted} size="sm" color="muted" />
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                    <div
                      className={cn('h-2.5 rounded-full transition-all', overallBarColor)}
                      style={{ width: `${Math.min(100, overallPct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-1.5">
                    <span className={cn('text-xs font-medium', overallStatusColor)}>
                      {overallPct >= 100 ? `${(overallPct - 100).toFixed(0)}% over budget` : `${overallPct.toFixed(0)}% used`}
                    </span>
                    {totalBudgeted > totalSpent ? (
                      <span className="text-xs text-gray-400">
                        <AmountDisplay cents={totalBudgeted - totalSpent} size="sm" color="muted" /> left
                      </span>
                    ) : (
                      <span className="text-xs text-red-400">Over budget</span>
                    )}
                  </div>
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
                        {c.name}: {c.budgeted !== null
                          ? `over by $${((c.spent - c.budgeted) / 100).toFixed(2)}`
                          : `$${(c.spent / 100).toFixed(2)} (no budget set)`}
                      </p>
                    ))}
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
                <p className="text-xs text-gray-400">Set budgets per category below to see your overall progress here.</p>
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
                  <Bar dataKey="totalSpent" radius={[2, 2, 0, 0]}>
                    {yearChartData.map((d, i) => (
                      <Cell
                        key={i}
                        fill={d.overspend > 0 ? '#ef4444' : d.noBudget > 0 ? '#d1d5db' : '#10b981'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}
        </div>{/* end left column */}

        {/* ── Right column on desktop: Category Budgets ── */}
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
                const isUnbudgeted = cat.budgeted === null && cat.spent > 0
                const pct = cat.budgeted ? (cat.spent / cat.budgeted) * 100 : null
                const isOver = isUnbudgeted || (pct !== null && pct > 100)
                const isWarn = !isUnbudgeted && pct !== null && pct >= 75 && pct <= 100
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
                                disabled={editValue === '' || isNaN(parseFloat(editValue)) || parseFloat(editValue) < 0}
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
                                  {cat.recurringDue > 0 && (
                                    <span className="text-[10px] text-gray-400 ml-0.5">+${(cat.recurringDue / 100).toFixed(0)} rec</span>
                                  )}
                                </>
                              ) : cat.recurringDue > 0 ? (
                                <>
                                  <Pencil size={10} />
                                  <span className="text-[10px] text-gray-400">${(cat.recurringDue / 100).toFixed(0)} rec only</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={10} />
                                  Set budget
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800">
                            {(pct !== null || isUnbudgeted) && (
                              <div
                                className={cn('h-1.5 rounded-full transition-all', barColor)}
                                style={{ width: isUnbudgeted ? '100%' : `${Math.min(100, pct!)}%` }}
                              />
                            )}
                          </div>
                          <div className="text-right flex-shrink-0">
                            {cat.budgeted !== null ? (
                              <span className={cn('text-xs font-medium', isOver ? 'text-red-500' : isWarn ? 'text-amber-500' : 'text-gray-500 dark:text-gray-400')}>
                                ${(cat.spent / 100).toFixed(0)} / ${(cat.budgeted / 100).toFixed(0)}
                              </span>
                            ) : (
                              <span className={cn('text-xs font-medium', isUnbudgeted ? 'text-red-500' : 'text-gray-400')}>
                                ${(cat.spent / 100).toFixed(0)} spent
                              </span>
                            )}
                          </div>
                        </div>

                        {isOver && (
                          <p className="text-[10px] text-red-500 mt-0.5">
                            {isUnbudgeted
                              ? 'No budget set — all spend over'
                              : `Over by $${((cat.spent - cat.budgeted!) / 100).toFixed(2)}`}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Add budget for other categories — expense categories only */}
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
                        <button onClick={() => saveEdit(c.id)} disabled={editValue === '' || isNaN(parseFloat(editValue)) || parseFloat(editValue) < 0} className="rounded-lg bg-primary-600 text-white p-1 disabled:opacity-40">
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
