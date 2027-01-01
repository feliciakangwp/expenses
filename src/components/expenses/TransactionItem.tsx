import { RefreshCw, Users } from 'lucide-react'
import { CategoryIcon } from '@/components/ui/CategoryIcon'
import { AmountDisplay } from '@/components/ui/AmountDisplay'
import type { Transaction } from '@/types'
import { formatTime } from '@/lib/utils'

interface TransactionItemProps {
  transaction: Transaction
  onClick?: () => void
}

export function TransactionItem({ transaction: t, onClick }: TransactionItemProps) {
  const isIncome = t.type === 'income'
  const isInvestment = t.type === 'investment'
  const cat = t.category
  const catIcon = cat?.icon ?? 'circle-ellipsis'
  const catColor = cat?.color ?? '#9ca3af'
  const catName = cat?.name ?? 'Uncategorized'

  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 px-5 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 active:bg-gray-100 dark:active:bg-gray-800 transition-colors text-left"
    >
      <CategoryIcon icon={catIcon} color={catColor} size="sm" />

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900 dark:text-gray-50 truncate">
          {t.description || t.merchant || catName}
        </p>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-xs text-gray-400 dark:text-gray-500">{formatTime(t.transaction_date)}</span>
          {t.is_recurring && (
            <>
              <span className="text-gray-200 dark:text-gray-700">·</span>
              <RefreshCw size={10} className="text-primary-400 dark:text-primary-500" />
            </>
          )}
          {t.payment_method && (
            <>
              <span className="text-gray-200 dark:text-gray-700">·</span>
              <span className="text-xs text-gray-400 dark:text-gray-500">{t.payment_method.name}</span>
            </>
          )}
          {t.split_amount != null && (
            <>
              <span className="text-gray-200 dark:text-gray-700">·</span>
              <Users size={10} className="text-primary-400 dark:text-primary-500" />
              <span className="text-xs text-primary-500 dark:text-primary-400">Split</span>
            </>
          )}
        </div>
      </div>

      <div className="text-right flex-shrink-0">
        <AmountDisplay
          cents={t.split_amount != null ? t.split_amount : t.amount}
          currency={t.currency}
          size="md"
          color={isIncome || isInvestment ? 'green' : 'default'}
          showSign={isIncome || isInvestment}
        />
        {t.split_amount != null && (
          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
            card ${(t.amount / 100).toFixed(2)}
          </p>
        )}
        {t.original_currency && t.original_amount && t.split_amount == null && (
          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
            {t.original_currency} {(t.original_amount / 100).toFixed(2)}
          </p>
        )}
      </div>
    </button>
  )
}
