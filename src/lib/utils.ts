import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, isToday, isYesterday, startOfWeek, endOfWeek, startOfMonth, endOfMonth, parseISO } from 'date-fns'
import { toZonedTime, formatInTimeZone } from 'date-fns-tz'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const TIMEZONE = 'Asia/Singapore'

export function formatCurrency(
  cents: number,
  currency = 'SGD',
  privacyMode = false
): string {
  if (privacyMode) return '••••'
  const amount = cents / 100
  return new Intl.NumberFormat('en-SG', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatAmount(cents: number, privacyMode = false): string {
  if (privacyMode) return '••••'
  return (cents / 100).toFixed(2)
}

export function formatDate(dateStr: string): string {
  const sgdDate = formatInTimeZone(parseISO(dateStr), TIMEZONE, 'yyyy-MM-dd')
  const todayDate = formatInTimeZone(new Date(), TIMEZONE, 'yyyy-MM-dd')
  const yesterdayDate = formatInTimeZone(new Date(Date.now() - 86400000), TIMEZONE, 'yyyy-MM-dd')
  if (sgdDate === todayDate) return 'Today'
  if (sgdDate === yesterdayDate) return 'Yesterday'
  return formatInTimeZone(parseISO(dateStr), TIMEZONE, 'd MMM yyyy')
}

export function formatDateShort(dateStr: string): string {
  return formatInTimeZone(parseISO(dateStr), TIMEZONE, 'd MMM')
}

export function formatTime(dateStr: string): string {
  return formatInTimeZone(parseISO(dateStr), TIMEZONE, 'h:mm a')
}

export function nowSGT(): string {
  const now = new Date()
  // Include +08:00 offset so PostgreSQL/Supabase stores the value in the correct UTC equivalent
  // rather than interpreting the wall-clock time as UTC.
  return formatInTimeZone(now, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssxxx")
}

/** Combine a user-picked date string (yyyy-MM-dd) with the current SGT wall-clock time. */
export function toSGTDatetime(dateStr: string): string {
  const timeStr = formatInTimeZone(new Date(), TIMEZONE, 'HH:mm:ssxxx')
  return `${dateStr}T${timeStr}`
}

export function todaySGT(): string {
  const now = new Date()
  return formatInTimeZone(now, TIMEZONE, 'yyyy-MM-dd')
}

export function getWeekRange(): { start: string; end: string } {
  const now = toZonedTime(new Date(), TIMEZONE)
  const start = startOfWeek(now, { weekStartsOn: 1 })
  const end = endOfWeek(now, { weekStartsOn: 1 })
  return {
    start: format(start, 'yyyy-MM-dd'),
    end: format(end, 'yyyy-MM-dd'),
  }
}

export function getMonthRange(): { start: string; end: string } {
  const now = toZonedTime(new Date(), TIMEZONE)
  const start = startOfMonth(now)
  const end = endOfMonth(now)
  return {
    start: format(start, 'yyyy-MM-dd'),
    end: format(end, 'yyyy-MM-dd'),
  }
}

export function getTodayRange(): { start: string; end: string } {
  const today = todaySGT()
  return { start: today, end: today }
}

export function parseCentsFromString(str: string): number {
  const numeric = parseFloat(str.replace(/[^0-9.]/g, ''))
  if (isNaN(numeric)) return 0
  return Math.round(numeric * 100)
}

export function groupTransactionsByDate<T extends { transaction_date: string }>(
  transactions: T[]
): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const t of transactions) {
    const date = formatInTimeZone(parseISO(t.transaction_date), TIMEZONE, 'yyyy-MM-dd')
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date)!.push(t)
  }
  return groups
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function generateId(): string {
  return crypto.randomUUID()
}
