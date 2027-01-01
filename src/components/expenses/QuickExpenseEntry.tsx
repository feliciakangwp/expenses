import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, ChevronUp, Check, CreditCard, Calendar, MessageSquare, Users } from 'lucide-react'
import type { Category, ForeignCurrency, PaymentMethod, Subcategory } from '@/types'

import { CategoryPicker } from './CategoryPicker'
import { Button } from '@/components/ui/Button'
import { cn, todaySGT, toSGTDatetime, parseCentsFromString } from '@/lib/utils'
import { format } from 'date-fns'

interface QuickExpenseEntryProps {
  categories: Category[]
  subcategories: Record<string, Subcategory[]>
  paymentMethods: PaymentMethod[]
  foreignCurrencies?: ForeignCurrency[]
  defaultPaymentMethodId?: string | null
  recentCategoryIds?: string[]
  onSave: (data: {
    category: Category
    subcategoryId: string | null
    amount: number
    splitAmount: number | null
    originalAmount: number | null
    originalCurrency: string | null
    exchangeRate: number | null
    paymentMethodId: string | null
    fromSavings: boolean
    description: string
    transactionDate: string
    isNeeds: boolean | null
    isRecurring: boolean
    recurringFrequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual'
    recurringEndDate: string | null
  }) => Promise<void>
}

export function QuickExpenseEntry({
  categories,
  subcategories,
  paymentMethods,
  foreignCurrencies = [],
  defaultPaymentMethodId,
  recentCategoryIds = [],
  onSave,
}: QuickExpenseEntryProps) {
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)
  const [amount, setAmount] = useState('0')
  const [selectedCurrencyCode, setSelectedCurrencyCode] = useState<string>('SGD')
  const [paymentMethodId, setPaymentMethodId] = useState<string | null>(defaultPaymentMethodId ?? null)
  const [subcategoryId, setSubcategoryId] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [transactionDate, setTransactionDate] = useState(todaySGT())
  const [isRecurring, setIsRecurring] = useState(false)
  const [recurringFreq, setRecurringFreq] = useState<'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual'>('monthly')
  const [recurringEndDate, setRecurringEndDate] = useState<string>('')
  const [showMore, setShowMore] = useState(true)
  const [fromSavings, setFromSavings] = useState(false)
  const [isSplit, setIsSplit] = useState(false)
  const [myAmount, setMyAmount] = useState('0')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const activeForeignCurrencies = foreignCurrencies.filter((fc) => fc.is_active)
  const selectedFX = activeForeignCurrencies.find((fc) => fc.code === selectedCurrencyCode) ?? null

  // Convert input amount to SGD cents
  const inputCents = parseCentsFromString(amount)
  const sgdCents = selectedFX ? Math.round(inputCents / selectedFX.rate) : inputCents
  const cents = sgdCents

  const myAmountCents = parseCentsFromString(myAmount)
  const mySGDCents = selectedFX ? Math.round(myAmountCents / selectedFX.rate) : myAmountCents

  const canSave = selectedCategory !== null && cents > 0 && (!isSplit || mySGDCents > 0)
  const currencySymbol = selectedFX ? selectedFX.symbol : '$'

  const handleSave = async () => {
    if (!canSave || !selectedCategory) return
    setSaving(true)
    try {
      await onSave({
        category: selectedCategory,
        subcategoryId,
        amount: cents,
        splitAmount: isSplit ? mySGDCents : null,
        originalAmount: selectedFX ? inputCents : null,
        originalCurrency: selectedFX ? selectedFX.code : null,
        exchangeRate: selectedFX ? selectedFX.rate : null,
        paymentMethodId: fromSavings ? null : paymentMethodId,
        fromSavings,
        description,
        transactionDate: toSGTDatetime(transactionDate),
        isNeeds: selectedCategory.is_needs,
        isRecurring,
        recurringFrequency: recurringFreq,
        recurringEndDate: recurringEndDate || null,
      })
      setSaved(true)
      setTimeout(() => {
        setSaved(false)
        setAmount('0')
        setDescription('')
        setSubcategoryId(null)
        setTransactionDate(format(new Date(), "yyyy-MM-dd"))
        setIsRecurring(false)
        setRecurringEndDate('')
        setFromSavings(false)
        setIsSplit(false)
        setMyAmount('0')
        setShowMore(true)
      }, 1200)
    } finally {
      setSaving(false)
    }
  }

  const catSubcats = selectedCategory ? (subcategories[selectedCategory.id] ?? []) : []
  const visiblePaymentMethods = paymentMethods.filter((p) => !p.is_archived)

  return (
    <div className="flex flex-col gap-4">
      {/* Category Picker */}
      <div>
        <p className="px-5 mb-3 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
          Category
        </p>
        <CategoryPicker
          categories={categories}
          selected={selectedCategory}
          onSelect={(cat) => {
            setSelectedCategory(cat)
            setSubcategoryId(null)
          }}
          recentIds={recentCategoryIds}
        />
      </div>

      {/* Currency Selector — only shown when active foreign currencies exist */}
      {activeForeignCurrencies.length > 0 && (
        <div className="px-5">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSelectedCurrencyCode('SGD')}
              className={cn(
                'rounded-xl px-3 py-1.5 text-sm font-medium transition-all',
                selectedCurrencyCode === 'SGD'
                  ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
              )}
            >
              $ SGD
            </button>
            {activeForeignCurrencies.map((fc) => (
              <button
                key={fc.id}
                onClick={() => setSelectedCurrencyCode(fc.code)}
                className={cn(
                  'rounded-xl px-3 py-1.5 text-sm font-medium transition-all',
                  selectedCurrencyCode === fc.code
                    ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                )}
              >
                {fc.symbol} {fc.code}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Amount Input — native keyboard on all devices */}
      <div className="px-5">
        <div className="flex items-center rounded-xl bg-gray-50 dark:bg-gray-800 focus-within:ring-2 focus-within:ring-primary-500/50">
          <span className="pl-4 text-2xl font-semibold text-gray-400 flex-shrink-0 select-none">
            {currencySymbol}
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={amount === '0' ? '' : amount}
            onChange={(e) => setAmount(e.target.value || '0')}
            onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            placeholder="0.00"
            className="flex-1 min-w-0 bg-transparent pl-1 pr-4 py-4 md:py-3 text-3xl font-bold text-gray-900 dark:text-gray-50 placeholder-gray-300 dark:placeholder-gray-700 outline-none"
          />
        </div>
        {selectedFX && inputCents > 0 && (
          <p className="text-xs text-primary-600 dark:text-primary-400 text-center mt-1.5 font-medium">
            = ${(sgdCents / 100).toFixed(2)} SGD
          </p>
        )}
        {!selectedFX && (
          <p className="text-xs text-gray-400 text-center mt-1.5">
            <span className="md:hidden">Tap above to enter amount</span>
            <span className="hidden md:inline">Type amount · Press <kbd className="rounded bg-gray-100 dark:bg-gray-800 px-1 py-0.5 text-[10px] font-mono">↵</kbd> to save</span>
          </p>
        )}
      </div>

      {/* Payment Method — always visible */}
      <div className="px-5">
        <label className="mb-2 flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
          <CreditCard size={12} />
          Payment method
        </label>
        <div className="flex flex-wrap gap-2">
          {visiblePaymentMethods.map((pm) => (
            <button
              key={pm.id}
              onClick={() => { setPaymentMethodId(pm.id === paymentMethodId ? null : pm.id); setFromSavings(false) }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-sm font-medium transition-all',
                !fromSavings && paymentMethodId === pm.id
                  ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
              )}
            >
              {pm.name}
            </button>
          ))}
          {/* SAVINGS virtual payment method */}
          <button
            onClick={() => { setFromSavings(!fromSavings); setPaymentMethodId(null) }}
            className={cn(
              'rounded-xl px-3 py-1.5 text-sm font-medium transition-all',
              fromSavings
                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-400/50'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
            )}
          >
            💰 Savings
          </button>
          {visiblePaymentMethods.length === 0 && (
            <p className="text-xs text-gray-400 dark:text-gray-500 py-1">No cards added — add one in Settings</p>
          )}
        </div>
        {fromSavings && (
          <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400">This will be recorded as a savings drawdown</p>
        )}
      </div>

      {/* More Details Toggle */}
      <div className="px-5">
        <button
          onClick={() => setShowMore(!showMore)}
          className="md:hidden flex w-full items-center justify-between py-2 text-sm font-medium text-gray-500 dark:text-gray-400"
        >
          <span>{showMore ? 'Less details' : 'More details'}</span>
          {showMore ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        <AnimatePresence>
          {showMore && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-3 pb-2">
                {/* Description */}
                <div className="relative">
                  <MessageSquare size={15} className="absolute left-3 top-3 text-gray-400" />
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Description"
                    className="w-full rounded-xl bg-gray-50 dark:bg-gray-800 pl-9 pr-3 py-2.5 text-sm text-gray-900 dark:text-gray-50 placeholder-gray-400 outline-none focus:ring-2 focus:ring-primary-500/50"
                  />
                </div>

                {/* Date */}
                <div className="relative">
                  <Calendar size={15} className="absolute left-3 top-3 text-gray-400" />
                  <input
                    type="date"
                    value={transactionDate}
                    onChange={(e) => setTransactionDate(e.target.value)}
                    className="w-full rounded-xl bg-gray-50 dark:bg-gray-800 pl-9 pr-3 py-2.5 text-sm text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
                  />
                </div>

                {/* Split expense */}
                <div>
                  <button
                    type="button"
                    onClick={() => { setIsSplit(!isSplit); if (isSplit) setMyAmount('0') }}
                    className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300"
                  >
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${isSplit ? 'bg-primary-600 border-primary-600' : 'border-gray-300 dark:border-gray-600'}`}>
                      {isSplit && <Check size={10} className="text-white" />}
                    </div>
                    <Users size={14} className="text-gray-400" />
                    Split expense
                  </button>
                  {isSplit && (
                    <div className="mt-2">
                      <label className="mb-1 block text-xs text-gray-500 dark:text-gray-400">My amount (my share)</label>
                      <div className="flex items-center rounded-xl bg-gray-50 dark:bg-gray-800 focus-within:ring-2 focus-within:ring-primary-500/50">
                        <span className="pl-3 text-lg font-semibold text-gray-400 flex-shrink-0 select-none">{currencySymbol}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={myAmount === '0' ? '' : myAmount}
                          onChange={(e) => setMyAmount(e.target.value || '0')}
                          placeholder="0.00"
                          className="flex-1 min-w-0 bg-transparent pl-1 pr-3 py-2.5 text-base font-semibold text-gray-900 dark:text-gray-50 placeholder-gray-300 dark:placeholder-gray-700 outline-none"
                        />
                      </div>
                      {mySGDCents > 0 && cents > 0 && (
                        <p className="mt-1 text-xs text-primary-600 dark:text-primary-400">
                          You pay {currencySymbol}{(mySGDCents / 100).toFixed(2)} · others pay {currencySymbol}{((cents - mySGDCents) / 100).toFixed(2)}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Recurring */}
                <div>
                  <button
                    type="button"
                    onClick={() => setIsRecurring(!isRecurring)}
                    className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300"
                  >
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${isRecurring ? 'bg-primary-600 border-primary-600' : 'border-gray-300 dark:border-gray-600'}`}>
                      {isRecurring && <Check size={10} className="text-white" />}
                    </div>
                    Recurring
                  </button>
                  {isRecurring && (
                    <div className="mt-2 flex flex-col gap-2">
                      <div className="flex gap-2 flex-wrap">
                        {(['weekly', 'biweekly', 'monthly', 'quarterly', 'annual'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setRecurringFreq(f)}
                            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-all capitalize ${recurringFreq === f ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <label className="mb-1 block text-xs text-gray-500 dark:text-gray-400">Ends on (optional)</label>
                        <input
                          type="date"
                          value={recurringEndDate}
                          onChange={(e) => setRecurringEndDate(e.target.value)}
                          className="w-full rounded-xl bg-gray-50 dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-50 outline-none focus:ring-2 focus:ring-primary-500/50"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Save Button */}
      <div className="px-5 pb-4">
        <Button
          onClick={handleSave}
          disabled={!canSave}
          loading={saving}
          size="lg"
          className={cn(
            'w-full text-base transition-all duration-300',
            saved && 'bg-emerald-500 hover:bg-emerald-500'
          )}
        >
          <AnimatePresence mode="wait">
            {saved ? (
              <motion.span
                key="saved"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                className="flex items-center gap-2"
              >
                <Check size={20} />
                Saved!
              </motion.span>
            ) : (
              <motion.span key="save" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                {canSave
                  ? selectedFX
                    ? `Save ${selectedFX.symbol}${amount === '0' ? '0.00' : amount} (=$${(sgdCents / 100).toFixed(2)})`
                    : isSplit && mySGDCents > 0
                    ? `Save — my share $${(mySGDCents / 100).toFixed(2)}`
                    : `Save $${amount === '0' ? '0.00' : amount}`
                  : selectedCategory
                  ? isSplit && cents > 0
                    ? 'Enter your share amount'
                    : 'Enter amount'
                  : 'Select a category'}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </div>
    </div>
  )
}
