'use client'

import { formatDistanceToNow } from 'date-fns'
import { ro } from 'date-fns/locale'
import { CircleDollarSign, ShoppingBag } from 'lucide-react'
import type { CoinTransaction } from '@/lib/types'

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString)
  return Number.isNaN(date.getTime())
    ? 'Data indisponibilă'
    : formatDistanceToNow(date, { addSuffix: true, locale: ro })
}

interface TransactionRowProps {
  transaction: CoinTransaction
  variant?: 'default' | 'bordered'
}

export function TransactionRow({ transaction, variant = 'default' }: TransactionRowProps) {
  const isEarned = transaction.amount > 0
  const bordered = variant === 'bordered'

  return (
    <div
      className={`animate-rise-in flex items-center gap-3 ${
        bordered
          ? 'rounded-lg border bg-card px-4 py-3'
          : 'px-5 py-3.5'
      }`}
    >
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          isEarned
            ? 'bg-emerald-100 dark:bg-emerald-900/30'
            : 'bg-red-100 dark:bg-red-900/30'
        }`}
      >
        {isEarned ? (
          <CircleDollarSign className="h-4 w-4 text-amber-700 dark:text-amber-400" />
        ) : (
          <ShoppingBag className="h-4 w-4 text-red-600 dark:text-red-400" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium leading-tight ${bordered ? 'line-clamp-1' : 'truncate'}`}>
          {transaction.description}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {formatTimestamp(transaction.timestamp)}
        </p>
      </div>

      <span
        className={`text-sm font-bold shrink-0 tabular-nums ${
          isEarned
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-red-600 dark:text-red-400'
        }`}
      >
        {isEarned ? '+' : ''}
        {transaction.amount}
        {typeof transaction.balanceAfter === 'number' && (
          <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
            Sold {transaction.balanceAfter}
          </span>
        )}
      </span>
    </div>
  )
}
