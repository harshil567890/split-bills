import type { Expense, Transfer } from '../shared/types.js'

export function splitAmount(amount: number, memberIds: string[]): Record<string, number> {
  const baseShare = Math.floor(amount / memberIds.length)
  const remainder = amount % memberIds.length

  return Object.fromEntries(
    [...memberIds].sort().map((id, index) => [id, baseShare + Number(index < remainder)]),
  )
}

export function calculateBalances(
  memberIds: string[],
  expenses: Array<Pick<Expense, 'amount' | 'paidBy' | 'shares'>>,
  settlements: Transfer[],
): Record<string, number> {
  const balances = Object.fromEntries(memberIds.map((id) => [id, 0]))

  for (const { amount, paidBy, shares } of expenses) {
    balances[paidBy] += amount
    for (const [id, share] of Object.entries(shares)) balances[id] -= share
  }

  for (const { from, to, amount } of settlements) {
    balances[from] += amount
    balances[to] -= amount
  }

  return balances
}

export function suggestPayments(balances: Record<string, number>): Transfer[] {
  const members = Object.keys(balances).sort()
  const debtors = members.filter((id) => balances[id] < 0)
    .map((id) => ({ id, remaining: -balances[id] }))
  const creditors = members.filter((id) => balances[id] > 0)
    .map((id) => ({ id, remaining: balances[id] }))
  const suggestions: Transfer[] = []
  let debtorIndex = 0
  let creditorIndex = 0

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex]
    const creditor = creditors[creditorIndex]
    const amount = Math.min(debtor.remaining, creditor.remaining)
    suggestions.push({ from: debtor.id, to: creditor.id, amount })
    debtor.remaining -= amount
    creditor.remaining -= amount
    if (debtor.remaining === 0) debtorIndex++
    if (creditor.remaining === 0) creditorIndex++
  }

  return suggestions
}
