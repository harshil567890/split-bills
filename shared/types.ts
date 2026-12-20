export interface User {
  id: string
  name: string
}

export interface Session {
  token: string
  user: User
  expiresAt: number
}

export interface GroupSummary {
  id: string
  name: string
  memberCount: number
}

export interface Expense {
  id: number
  description: string
  amount: number
  paidBy: string
  createdAt: string
  shares: Record<string, number>
}

export interface Transfer {
  from: string
  to: string
  amount: number
}

export interface Settlement extends Transfer {
  id: number
  createdAt: string
}

export interface GroupDetail extends GroupSummary {
  members: Array<User & { balance: number }>
  expenses: Expense[]
  settlements: Settlement[]
  suggestions: Transfer[]
}

export const MIN_EXPENSE = 100
export const MAX_AMOUNT = 10_000_000
