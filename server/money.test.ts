import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateBalances, splitAmount, suggestPayments } from './money.js'
import { parseRupees, rupees } from '../client/api.js'

test('equal and remainder splits are exact and stable', () => {
  assert.deepEqual(splitAmount(90_000, ['riya', 'amit', 'neha']), {
    amit: 30_000, neha: 30_000, riya: 30_000,
  })
  const split = splitAmount(10_000, ['neha', 'riya', 'amit'])
  assert.deepEqual(split, { amit: 3_334, neha: 3_333, riya: 3_333 })
  assert.equal(Object.values(split).reduce((total, share) => total + share, 0), 10_000)
})

test('balances include the payer share and remain zero-sum after a settlement', () => {
  const ids = ['amit', 'neha', 'riya']
  const expenses = [{ amount: 10_000, paidBy: 'amit', shares: splitAmount(10_000, ids) }]
  const balances = calculateBalances(ids, expenses, [{ from: 'neha', to: 'amit', amount: 1_000 }])
  assert.deepEqual(balances, { amit: 5_666, neha: -2_333, riya: -3_333 })
  assert.equal(Object.values(balances).reduce((total, balance) => total + balance, 0), 0)
})

test('deterministic suggestions settle debts without mutating balances', () => {
  const balances = { riya: -5_000, neha: 3_000, amit: 2_000 }
  const payments = suggestPayments(balances)
  assert.deepEqual(payments, [
    { from: 'riya', to: 'amit', amount: 2_000 },
    { from: 'riya', to: 'neha', amount: 3_000 },
  ])
  assert.deepEqual(balances, { riya: -5_000, neha: 3_000, amit: 2_000 })
  assert.deepEqual(suggestPayments({ amit: 0, riya: 0 }), [])
})

test('rupee input converts to exact integer paise and enforces precision and bounds', () => {
  assert.equal(parseRupees('1000.01', 100), 100_001)
  assert.equal(parseRupees('1.1', 100), 110)
  assert.equal(parseRupees('100000', 100), 10_000_000)
  assert.throws(() => parseRupees('0.99', 100))
  assert.throws(() => parseRupees('100000.01', 100))
  assert.throws(() => parseRupees('1.001', 100))
  assert.equal(rupees(90_000), '₹900.00')
})
