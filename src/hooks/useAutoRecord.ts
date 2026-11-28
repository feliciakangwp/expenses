import { useEffect, useRef } from 'react'
import { format, parseISO, addWeeks, addMonths, addYears } from 'date-fns'
import { useAppStore } from '@/store/app'
import { useData } from '@/hooks/useData'
import { useToast } from '@/components/ui/Toast'
import { nowSGT } from '@/lib/utils'
import type { Frequency } from '@/types'

function advanceDate(date: string, freq: Frequency): string {
  const d = parseISO(date)
  switch (freq) {
    case 'weekly': return format(addWeeks(d, 1), 'yyyy-MM-dd')
    case 'biweekly': return format(addWeeks(d, 2), 'yyyy-MM-dd')
    case 'monthly': return format(addMonths(d, 1), 'yyyy-MM-dd')
    case 'quarterly': return format(addMonths(d, 3), 'yyyy-MM-dd')
    case 'annual': return format(addYears(d, 1), 'yyyy-MM-dd')
  }
}

// Runs at app level to auto-record recurring payments due today or earlier.
// Uses a session-scoped Set to prevent double-recording within a session.
// Runs whenever recurringExpenses.length changes, so newly added recurring items
// are picked up immediately even if the daily run already happened.
export function useAutoRecord() {
  const { recurringExpenses } = useAppStore()
  const { saveTransaction, editRecurring } = useData()
  const { toast } = useToast()
  const processedIds = useRef(new Set<string>())
  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    const { recurringExpenses: allRec, categories: allCats } = useAppStore.getState()
    if (allRec.length === 0) return

    // Deactivate schedules past their end date
    const pastEnd = allRec.filter((r) => r.is_active && r.end_date && r.next_payment_date > r.end_date)
    for (const rec of pastEnd) {
      editRecurring({ ...rec, is_active: false, updated_at: nowSGT() })
    }

    // Items due today or earlier that haven't been processed this session
    const dueNow = allRec.filter(
      (r) =>
        r.is_active &&
        r.next_payment_date <= today &&
        (!r.end_date || r.next_payment_date <= r.end_date) &&
        !processedIds.current.has(r.id)
    )
    if (dueNow.length === 0) return

    // Mark as processed before async work to prevent concurrent double-runs
    dueNow.forEach((r) => processedIds.current.add(r.id))

    Promise.all(
      dueNow.map((rec) => {
        const cat = allCats.find((c) => c.id === rec.category_id)
        if (!cat) return Promise.resolve()
        return saveTransaction({
          categoryId: rec.category_id,
          subcategoryId: rec.subcategory_id,
          amount: rec.amount,
          paymentMethodId: rec.payment_method_id,
          description: rec.name,
          transactionDate: `${rec.next_payment_date}T00:00:00`,
          notes: '',
          isNeeds: cat.is_needs,
          type: 'expense',
          isRecurring: true,
          recurringExpenseId: rec.id,
        }).then(() => {
          const nextDate = advanceDate(rec.next_payment_date, rec.frequency)
          const shouldDeactivate = !!(rec.end_date && nextDate > rec.end_date)
          editRecurring({ ...rec, next_payment_date: nextDate, is_active: shouldDeactivate ? false : rec.is_active, updated_at: nowSGT() })
        })
      })
    ).then(() => {
      if (dueNow.length === 1) {
        toast(`${dueNow[0].name} recorded automatically`, { type: 'info' })
      } else {
        toast(`${dueNow.length} recurring payments recorded automatically`, { type: 'info' })
      }
    })
  }, [recurringExpenses.length]) // eslint-disable-line react-hooks/exhaustive-deps
}
