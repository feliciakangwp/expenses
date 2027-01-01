import { useCallback, useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useAppStore } from '@/store/app'
import type { AccentColor } from '@/store/app'
import type { Transaction, Category, ForeignCurrency, PaymentMethod, Investment, RecurringExpense } from '@/types'
import { generateId, nowSGT } from '@/lib/utils'
import { DEFAULT_CATEGORIES, DEFAULT_SUBCATEGORIES } from '@/data/categories'

export function useData() {
  const {
    user, isDemoMode,
    setTransactions, setCategories, setPaymentMethods, setBudgets,
    setInvestments, setRecurringExpenses,
    setForeignCurrencies,
    setSavingsOpeningBalance,
    addTransaction, updateTransaction, deleteTransaction,
    addCategory, updateCategory, removeCategory,
    addPaymentMethod, removePaymentMethod, updatePaymentMethod,
    addInvestment, updateInvestment, removeInvestment,
    addRecurringExpense, updateRecurringExpense, removeRecurringExpense,
    setTheme, setAccentColor,
    setLoading, loadDemoData,
  } = useAppStore()

  const fetchAll = useCallback(async () => {
    // Always read user from store at call time — avoids stale closure when called from useAuth's onAuthStateChange
    const currentUser = useAppStore.getState().user
    if (isDemoMode || !isSupabaseConfigured || !currentUser) return

    setLoading(true)
    try {
      const [catRes, txRes, pmRes, budgetRes, invRes, recRes] = await Promise.all([
        supabase.from('categories').select('*').eq('user_id', currentUser.id).eq('is_archived', false).order('sort_order'),
        supabase.from('transactions').select('*, category:categories(*), payment_method:payment_methods(*)').eq('user_id', currentUser.id).order('transaction_date', { ascending: false }).limit(500),
        supabase.from('payment_methods').select('*').eq('user_id', currentUser.id).eq('is_archived', false).order('sort_order'),
        supabase.from('budgets').select('*').eq('user_id', currentUser.id),
        supabase.from('investments').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }),
        supabase.from('recurring_expenses').select('*').eq('user_id', currentUser.id).order('next_payment_date', { ascending: true }),
      ])

      let cats = catRes.data as Category[] | null
      if (!cats || cats.length === 0) {
        const toInsert = DEFAULT_CATEGORIES
          .map((c, i) => ({ id: generateId(), user_id: currentUser.id, ...c, is_system: false, sort_order: i + 1, created_at: nowSGT(), updated_at: nowSGT() }))
        const { data: inserted } = await supabase.from('categories').insert(toInsert as any).select('*')
        cats = inserted as Category[] | null
      }
      if (cats) setCategories(cats)
      if (txRes.data) setTransactions(txRes.data as Transaction[])
      if (pmRes.data) setPaymentMethods(pmRes.data as PaymentMethod[])
      if (budgetRes.data) setBudgets(budgetRes.data)
      if (invRes.data) setInvestments(invRes.data as Investment[])
      if (recRes.data) setRecurringExpenses(recRes.data as RecurringExpense[])

      // Load theme/accentColor/foreignCurrencies from user metadata.
      // getUser() makes a live server request so we always get fresh metadata,
      // avoiding the stale cached session that getSession() can return on other devices.
      const { data: { user: freshUser } } = await supabase.auth.getUser()
      const meta = freshUser?.user_metadata ?? currentUser.user_metadata
      if (meta?.theme) setTheme(meta.theme)
      if (meta?.accentColor) setAccentColor(meta.accentColor as AccentColor)
      if (meta?.foreignCurrencies && Array.isArray(meta.foreignCurrencies)) {
        setForeignCurrencies(meta.foreignCurrencies as ForeignCurrency[])
      }
      if (typeof meta?.savingsOpeningBalance === 'number') {
        setSavingsOpeningBalance(meta.savingsOpeningBalance)
      }
    } finally {
      setLoading(false)
    }
  }, [isDemoMode, setCategories, setTransactions, setPaymentMethods, setBudgets, setInvestments, setRecurringExpenses, setTheme, setAccentColor, setLoading])

  const saveTransaction = useCallback(
    async (data: {
      categoryId: string
      subcategoryId: string | null
      amount: number
      currency?: string
      originalAmount?: number | null
      originalCurrency?: string | null
      exchangeRate?: number | null
      paymentMethodId: string | null
      description: string
      merchant?: string
      transactionDate: string
      notes: string
      splitAmount?: number | null
      isNeeds: boolean | null
      isFixed?: boolean | null
      type?: Transaction['type']
      isRecurring?: boolean
      recurringExpenseId?: string | null
    }): Promise<Transaction | null> => {
      const newTx: Transaction = {
        id: generateId(),
        user_id: user?.id ?? 'demo-user',
        type: data.type ?? 'expense',
        category_id: data.categoryId,
        subcategory_id: data.subcategoryId,
        amount: data.amount,
        currency: data.currency ?? 'SGD',
        original_amount: data.originalAmount ?? null,
        original_currency: data.originalCurrency ?? null,
        exchange_rate: data.exchangeRate ?? null,
        description: data.description || null,
        merchant: data.merchant ?? null,
        payment_method_id: data.paymentMethodId,
        is_needs: data.isNeeds,
        is_fixed: data.isFixed ?? null,
        is_recurring: data.isRecurring ?? false,
        recurring_expense_id: data.recurringExpenseId ?? null,
        notes: data.notes || null,
        split_amount: data.splitAmount ?? null,
        transaction_date: data.transactionDate,
        created_at: nowSGT(),
        updated_at: nowSGT(),
      }

      if (isDemoMode) {
        const categories = useAppStore.getState().categories
        const paymentMethods = useAppStore.getState().paymentMethods
        const enriched: Transaction = {
          ...newTx,
          category: categories.find((c) => c.id === newTx.category_id),
          payment_method: paymentMethods.find((p) => p.id === newTx.payment_method_id),
        }
        addTransaction(enriched)
        return enriched
      }

      const insertData = {
        id: newTx.id,
        user_id: user!.id,
        type: newTx.type,
        category_id: newTx.category_id,
        subcategory_id: newTx.subcategory_id,
        amount: newTx.amount,
        currency: newTx.currency,
        original_amount: newTx.original_amount,
        original_currency: newTx.original_currency,
        exchange_rate: newTx.exchange_rate,
        description: newTx.description,
        merchant: newTx.merchant,
        payment_method_id: newTx.payment_method_id,
        is_needs: newTx.is_needs,
        is_fixed: newTx.is_fixed,
        is_recurring: newTx.is_recurring,
        recurring_expense_id: newTx.recurring_expense_id,
        notes: newTx.notes,
        split_amount: newTx.split_amount,
        transaction_date: newTx.transaction_date,
        created_at: newTx.created_at,
        updated_at: newTx.updated_at,
      }

      const { data: saved, error } = await supabase
        .from('transactions')
        .insert(insertData as any)
        .select('*, category:categories(*), payment_method:payment_methods(*)')
        .single()

      if (error) throw error
      if (saved) {
        addTransaction(saved as Transaction)
        return saved as Transaction
      }
      return null
    },
    [isDemoMode, user, addTransaction]
  )

  const editTransaction = useCallback(
    async (id: string, data: Partial<Transaction>): Promise<void> => {
      if (isDemoMode) {
        const existing = useAppStore.getState().transactions.find((t) => t.id === id)
        if (existing) {
          const cats = useAppStore.getState().categories
          const pms = useAppStore.getState().paymentMethods
          const updated: Transaction = {
            ...existing,
            ...data,
            updated_at: nowSGT(),
            category: data.category_id
              ? cats.find((c) => c.id === data.category_id)
              : existing.category,
            payment_method: data.payment_method_id !== undefined
              ? pms.find((p) => p.id === data.payment_method_id)
              : existing.payment_method,
          }
          updateTransaction(updated)
        }
        return
      }

      const updatePayload: Record<string, unknown> = { ...data, updated_at: nowSGT() }
      const { data: updated, error } = await (supabase as any)
        .from('transactions')
        .update(updatePayload)
        .eq('id', id)
        .select('*, category:categories(*), payment_method:payment_methods(*)')
        .single()

      if (error) throw error
      if (updated) updateTransaction(updated as Transaction)
    },
    [isDemoMode, updateTransaction]
  )

  const removeTransaction = useCallback(
    async (id: string): Promise<void> => {
      if (isDemoMode) {
        deleteTransaction(id)
        return
      }
      const { error } = await supabase.from('transactions').delete().eq('id', id)
      if (error) throw error
      deleteTransaction(id)
    },
    [isDemoMode, deleteTransaction]
  )

  const restoreTransaction = useCallback(
    async (tx: Transaction): Promise<void> => {
      addTransaction(tx)
      if (isDemoMode) return
      const row = {
        id: tx.id, user_id: tx.user_id, type: tx.type,
        category_id: tx.category_id, subcategory_id: tx.subcategory_id,
        amount: tx.amount, currency: tx.currency,
        original_amount: tx.original_amount, original_currency: tx.original_currency,
        exchange_rate: tx.exchange_rate, description: tx.description,
        merchant: tx.merchant, payment_method_id: tx.payment_method_id,
        is_needs: tx.is_needs, is_fixed: tx.is_fixed,
        is_recurring: tx.is_recurring, recurring_expense_id: tx.recurring_expense_id,
        notes: tx.notes, transaction_date: tx.transaction_date,
        created_at: tx.created_at, updated_at: tx.updated_at,
      }
      const { error } = await supabase.from('transactions').insert([row] as any)
      if (error) console.error('restoreTransaction:', error)
    },
    [isDemoMode, addTransaction]
  )

  const savePaymentMethod = useCallback(
    async (pm: PaymentMethod): Promise<void> => {
      if (isDemoMode) {
        addPaymentMethod(pm)
        return
      }
      const { error } = await supabase.from('payment_methods').insert([pm] as any)
      if (error) throw error
      addPaymentMethod(pm)
    },
    [isDemoMode, addPaymentMethod]
  )

  const deletePaymentMethod = useCallback(
    async (id: string): Promise<void> => {
      if (isDemoMode) {
        removePaymentMethod(id)
        return
      }
      const { error } = await supabase.from('payment_methods').delete().eq('id', id)
      if (error) throw error
      removePaymentMethod(id)
    },
    [isDemoMode, removePaymentMethod]
  )

  const editPaymentMethod = useCallback(
    async (pm: PaymentMethod): Promise<void> => {
      updatePaymentMethod(pm)
      if (isDemoMode || !isSupabaseConfigured) return
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from('payment_methods') as any).update({ name: pm.name, updated_at: pm.updated_at }).eq('id', pm.id)
      if (error) throw error
    },
    [isDemoMode, updatePaymentMethod]
  )

  // Budget
  const saveBudget = useCallback(
    async (year: number, month: number, amount: number): Promise<void> => {
      const store = useAppStore.getState()
      const existing = store.budgets.find((b) => !b.category_id && b.period === 'monthly' && b.year === year && b.month === month)
      if (isDemoMode) { store.setBudgetForMonth(year, month, amount); return }
      if (existing) {
        await (supabase.from('budgets') as any).update({ amount, updated_at: nowSGT() }).eq('id', existing.id)
      } else {
        const row = { id: generateId(), user_id: user!.id, category_id: null, amount, period: 'monthly', year, month, created_at: nowSGT(), updated_at: nowSGT() }
        await supabase.from('budgets').insert([row] as any)
      }
      store.setBudgetForMonth(year, month, amount)
    },
    [isDemoMode, user]
  )

  const saveCategoryBudget = useCallback(
    async (year: number, month: number, categoryId: string, amount: number): Promise<void> => {
      const store = useAppStore.getState()
      const existing = store.budgets.find((b) => b.category_id === categoryId && b.period === 'monthly' && b.year === year && b.month === month)
      if (isDemoMode) { store.setCategoryBudget(year, month, categoryId, amount); return }
      if (existing) {
        await (supabase.from('budgets') as any).update({ amount, updated_at: nowSGT() }).eq('id', existing.id)
      } else {
        const row = { id: generateId(), user_id: user!.id, category_id: categoryId, amount, period: 'monthly', year, month, created_at: nowSGT(), updated_at: nowSGT() }
        await supabase.from('budgets').insert([row] as any)
      }
      store.setCategoryBudget(year, month, categoryId, amount)
    },
    [isDemoMode, user]
  )

  const deleteCategoryBudget = useCallback(
    async (year: number, month: number, categoryId: string): Promise<void> => {
      const store = useAppStore.getState()
      store.removeCategoryBudget(year, month, categoryId)
      if (isDemoMode) return
      await supabase.from('budgets').delete()
        .eq('user_id', user!.id)
        .eq('category_id', categoryId)
        .eq('period', 'monthly')
        .eq('year', year)
        .eq('month', month)
    },
    [isDemoMode, user]
  )

  // Investments — optimistic: update store first so UI responds immediately
  const saveInvestment = useCallback(
    async (inv: Investment): Promise<void> => {
      addInvestment(inv)
      if (isDemoMode) return
      const { error } = await supabase.from('investments').insert([inv] as any)
      if (error) console.error('saveInvestment:', error)
    },
    [isDemoMode, addInvestment]
  )

  const editInvestment = useCallback(
    async (inv: Investment): Promise<void> => {
      updateInvestment(inv)
      if (isDemoMode) return
      const { error } = await (supabase.from('investments') as any).update({ ...inv, updated_at: nowSGT() }).eq('id', inv.id)
      if (error) console.error('editInvestment:', error)
    },
    [isDemoMode, updateInvestment]
  )

  const deleteInvestment = useCallback(
    async (id: string): Promise<void> => {
      removeInvestment(id)
      if (isDemoMode) return
      const { error } = await supabase.from('investments').delete().eq('id', id)
      if (error) console.error('deleteInvestment:', error)
    },
    [isDemoMode, removeInvestment]
  )

  // Recurring expenses — optimistic
  // Strip joined fields (category, payment_method) before sending to Supabase
  const toRecurringRow = (rec: RecurringExpense) => ({
    id: rec.id, user_id: rec.user_id, name: rec.name, amount: rec.amount,
    currency: rec.currency, category_id: rec.category_id, subcategory_id: rec.subcategory_id,
    payment_method_id: rec.payment_method_id, frequency: rec.frequency,
    next_payment_date: rec.next_payment_date, end_date: rec.end_date ?? null, is_active: rec.is_active,
    auto_record: rec.auto_record, notes: rec.notes,
    created_at: rec.created_at, updated_at: rec.updated_at,
  })

  const saveRecurring = useCallback(
    async (rec: RecurringExpense): Promise<void> => {
      addRecurringExpense(rec)
      if (isDemoMode) return
      const { error } = await supabase.from('recurring_expenses').insert([toRecurringRow(rec)] as any)
      if (error) {
        removeRecurringExpense(rec.id) // roll back optimistic update
        throw error
      }
    },
    [isDemoMode, addRecurringExpense, removeRecurringExpense]
  )

  const editRecurring = useCallback(
    async (rec: RecurringExpense): Promise<void> => {
      updateRecurringExpense(rec)
      if (isDemoMode) return
      const row = { ...toRecurringRow(rec), updated_at: nowSGT() }
      const { error } = await (supabase.from('recurring_expenses') as any).update(row).eq('id', rec.id)
      if (error) console.error('editRecurring:', error)
    },
    [isDemoMode, updateRecurringExpense]
  )

  const deleteRecurring = useCallback(
    async (id: string): Promise<void> => {
      removeRecurringExpense(id)
      if (isDemoMode) return
      const { error } = await supabase.from('recurring_expenses').delete().eq('id', id)
      if (error) console.error('deleteRecurring:', error)
    },
    [isDemoMode, removeRecurringExpense]
  )

  // Categories
  const saveCategory = useCallback(
    async (cat: Category): Promise<void> => {
      if (isDemoMode) { addCategory(cat); return }
      const { error } = await supabase.from('categories').insert([cat] as any)
      if (error) throw error
      addCategory(cat)
    },
    [isDemoMode, addCategory]
  )

  const editCategory = useCallback(
    async (cat: Category): Promise<void> => {
      if (isDemoMode) { updateCategory(cat); return }
      const { error } = await (supabase.from('categories') as any).update({ ...cat, updated_at: nowSGT() }).eq('id', cat.id)
      if (error) throw error
      updateCategory(cat)
    },
    [isDemoMode, updateCategory]
  )

  const deleteCategory = useCallback(
    async (id: string): Promise<void> => {
      if (isDemoMode) { removeCategory(id); return }
      const { error } = await supabase.from('categories').delete().eq('id', id)
      if (error) throw error
      removeCategory(id)
    },
    [isDemoMode, removeCategory]
  )

  // Preferences — save theme/accentColor to Supabase user metadata
  const savePreferences = useCallback(
    async (prefs: { theme?: string; accentColor?: string }): Promise<void> => {
      if (isDemoMode || !isSupabaseConfigured) return
      await supabase.auth.updateUser({ data: { ...user?.user_metadata, ...prefs } })
    },
    [isDemoMode, user]
  )

  // Foreign currencies — sync to Supabase user metadata so they persist across devices
  const saveForeignCurrencies = useCallback(
    async (currencies: ForeignCurrency[]): Promise<void> => {
      if (isDemoMode || !isSupabaseConfigured) return
      await supabase.auth.updateUser({ data: { ...user?.user_metadata, foreignCurrencies: currencies } })
    },
    [isDemoMode, user]
  )

  // Savings — opening balance synced via user metadata
  const saveOpeningBalance = useCallback(
    async (amount: number): Promise<void> => {
      setSavingsOpeningBalance(amount)
      if (isDemoMode || !isSupabaseConfigured) return
      await supabase.auth.updateUser({
        data: { ...user?.user_metadata, savingsOpeningBalance: amount },
      })
    },
    [isDemoMode, user, setSavingsOpeningBalance]
  )

  return {
    fetchAll,
    saveTransaction, editTransaction, removeTransaction, restoreTransaction,
    saveCategory, editCategory, deleteCategory,
    savePaymentMethod, editPaymentMethod, deletePaymentMethod,
    saveBudget, saveCategoryBudget, deleteCategoryBudget,
    saveInvestment, editInvestment, deleteInvestment,
    saveRecurring, editRecurring, deleteRecurring,
    savePreferences, saveForeignCurrencies, saveOpeningBalance,
  }
}
