import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { Expense, GroupDetail, GroupSummary, Session, Settlement, User } from '../shared/types.js'
import { demoPassword } from '../shared/demo-users.js'
import { createApp } from './app.js'
import { initializeDatabase } from './db.js'

test('live API authorization, amount rules, settlements, and disk persistence', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'split-bills-test-'))
  const secret = randomBytes(32).toString('hex')
  const path = join(directory, 'postgres')
  let db = new PGlite(path)
  let server = createApp(db, secret).listen(0, '127.0.0.1')

  async function call<T>(route: string, expectedStatus: number, token?: string, body?: object): Promise<T> {
    const address = server.address()
    assert(address && typeof address !== 'string')
    const response = await fetch(`http://127.0.0.1:${address.port}${route}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    })
    const data = await response.json()
    assert.equal(response.status, expectedStatus, `${route} returned ${JSON.stringify(data)}`)
    return data
  }

  async function login(email: string) {
    const { token } = await call<Session>('/auth/login', 200, undefined, { email, password: demoPassword })
    return token
  }

  async function stop() {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await db.close()
  }

  try {
    await once(server, 'listening')
    await initializeDatabase(db)
    await initializeDatabase(db)
    await call('/groups', 401)
    await call('/groups', 401, 'invalid-token')
    await call('/auth/login', 401, undefined, { email: 'amit@example.test', password: 'wrong password' })
    const amit = await login('amit@example.test')
    const neha = await login('neha@example.test')
    const riya = await login('riya@example.test')
    const users = await call<User[]>('/users', 200, amit)
    assert.equal(users.length, 3)
    assert.deepEqual(Object.keys(users[0]).sort(), ['id', 'name'])
    await call('/groups', 400, amit, { name: 'Goa Trip', memberIds: ['amit', 'amit'] })
    await call('/groups', 400, amit, { name: 'Goa Trip', memberIds: ['unknown'] })
    const group = await call<GroupSummary>('/groups', 201, amit, { name: ' Goa Trip ', memberIds: ['neha', 'neha'] })
    assert.equal(group.name, 'Goa Trip')
    assert.equal(group.memberCount, 2)
    const groupPath = `/groups/${group.id}`
    assert.deepEqual(await call('/groups', 200, neha), [group])
    assert.deepEqual(await call('/groups', 200, riya), [])
    await call('/groups/00000000-0000-0000-0000-000000000000', 404, riya)
    await call(groupPath, 403, riya)
    await call(`${groupPath}/expenses`, 403, riya, { description: 'Tea', amount: 100, paidBy: 'neha' })
    await call(`${groupPath}/settlements`, 403, riya, { from: 'neha', to: 'amit', amount: 100 })
    await call(`${groupPath}/expenses`, 400, neha, { description: 'Tea', amount: 100, paidBy: 'riya' })
    for (const amount of [99, 100.5, '100', 10_000_001]) {
      const { message } = await call<{ message: string }>(`${groupPath}/expenses`, 400, neha,
        { description: 'Tea', amount, paidBy: 'amit' })
      assert.match(message, /Amount/)
    }
    await call(`${groupPath}/expenses`, 201, neha, { description: 'Tea', amount: 100, paidBy: 'amit' })
    await call(`${groupPath}/expenses`, 201, neha, { description: 'Hotel', amount: 10_000_000, paidBy: 'neha' })
    const detail = await call<GroupDetail>(groupPath, 200, amit)
    assert.deepEqual(detail.members.map(({ id }) => id), ['amit', 'neha'])
    assert.deepEqual(detail.expenses.map(({ description }) => description), ['Hotel', 'Tea'])
    assert.deepEqual(detail.suggestions, [{ from: 'amit', to: 'neha', amount: 4_999_950 }])

    const three = await call<GroupSummary>('/groups', 201, amit, { name: 'All members', memberIds: ['riya', 'neha'] })
    const expense = await call<Expense>(`/groups/${three.id}/expenses`, 201, riya,
      { description: 'Dinner', amount: 10_000, paidBy: 'amit' })
    assert.deepEqual(expense.shares, { amit: 3_334, neha: 3_333, riya: 3_333 })
    await call(`${groupPath}/settlements`, 400, amit, { from: 'amit', to: 'amit', amount: 100 })
    await call(`${groupPath}/settlements`, 400, amit, { from: 'amit', to: 'neha', amount: 0 })
    const settlement = await call<Settlement>(`${groupPath}/settlements`, 201, amit,
      { from: 'amit', to: 'neha', amount: 4_999_950 })
    assert.equal(settlement.amount, 4_999_950)

    await stop()
    db = new PGlite(path)
    await initializeDatabase(db)
    server = createApp(db, secret).listen(0, '127.0.0.1')
    await once(server, 'listening')
    const reopened = await call<GroupDetail>(groupPath, 200, amit)
    assert.deepEqual(reopened.expenses, detail.expenses)
    assert.deepEqual(reopened.members.map(({ balance }) => balance), [0, 0])
    assert.deepEqual(reopened.settlements, [settlement])
    assert.deepEqual(reopened.suggestions, [])
  } finally {
    try {
      if (server.listening) await stop()
      else if (!db.closed) await db.close()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
})
